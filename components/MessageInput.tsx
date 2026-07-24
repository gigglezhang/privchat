"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Paperclip, Mic, Square, SendHorizontal, Smile, X } from "lucide-react";
import type { EmojiClickData } from "emoji-picker-react";
import { Theme } from "emoji-picker-react";
import { getSocket } from "@/lib/socket";
import type { AttachmentDTO, MessageDTO } from "@/lib/types";
import Avatar from "@/components/Avatar";

const EmojiPicker = dynamic(() => import("emoji-picker-react"), { ssr: false });

function base64ToFile(b64: string, fileName: string): File {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new File([bytes], fileName, { type: "image/png" });
}

async function uploadFile(file: File | Blob, fileName: string, mimeType: string): Promise<AttachmentDTO | null> {
  const size = file.size;
  const presign = await fetch("/api/upload", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fileName, mimeType, size }),
  });
  if (!presign.ok) return null;
  const { uploadUrl, objectKey, url } = await presign.json();
  const put = await fetch(uploadUrl, { method: "PUT", body: file, headers: { "Content-Type": mimeType } });
  if (!put.ok) return null;
  return { fileName, mimeType, size, objectKey, url };
}

function imageSize(file: File): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function videoMeta(file: File): Promise<{ width: number; height: number; duration: number } | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.onloadedmetadata = () => {
      URL.revokeObjectURL(url);
      resolve({
        width: video.videoWidth,
        height: video.videoHeight,
        duration: Math.round(video.duration),
      });
    };
    video.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    video.src = url;
  });
}

export default function MessageInput({
  conversationId,
  members,
  meId,
  replyTo,
  onCancelReply,
  onSend,
}: {
  conversationId: string;
  members?: { userId: string; user: { id: string; name: string; avatarUrl?: string | null } }[];
  meId?: string;
  replyTo: MessageDTO | null;
  onCancelReply: () => void;
  onSend: (payload: { type: string; content: string; attachments?: AttachmentDTO[]; mentionIds?: string[] }) => void;
}) {
  const [value, setValue] = useState("");
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [showEmoji, setShowEmoji] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const emojiWrapRef = useRef<HTMLDivElement>(null);
  const [uploading, setUploading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [pendingShot, setPendingShot] = useState<{ file: File; preview: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const typingTimer = useRef<NodeJS.Timeout | null>(null);
  const isTypingSent = useRef(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordStart = useRef(0);

  useEffect(() => {
    let cancelled = false;
    let unlisten: (() => void) | undefined;
    (async () => {
      const { isTauri } = await import("@tauri-apps/api/core");
      if (!isTauri()) return;
      const { listen } = await import("@tauri-apps/api/event");
      const u = await listen<string>("screenshot:done", (e) => {
        const file = base64ToFile(e.payload, `截图-${Date.now()}.png`);
        setPendingShot((old) => {
          if (old) URL.revokeObjectURL(old.preview);
          return { file, preview: URL.createObjectURL(file) };
        });
      });
      if (cancelled) u();
      else unlisten = u;
    })().catch(() => {});
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    if (!showEmoji) return;
    function onDown(e: MouseEvent) {
      if (emojiWrapRef.current && !emojiWrapRef.current.contains(e.target as Node)) {
        setShowEmoji(false);
      }
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [showEmoji]);

  function insertEmoji(data: EmojiClickData) {
    const el = textareaRef.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const next = value.slice(0, start) + data.emoji + value.slice(end);
    setValue(next);
    setMentionQuery(null);
    el?.focus();
    const caret = start + data.emoji.length;
    setTimeout(() => el?.setSelectionRange(caret, caret), 0);
  }

  function emitTyping(isTyping: boolean) {
    getSocket().emit("typing", { conversationId, isTyping });
    isTypingSent.current = isTyping;
  }

  function onChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    const v = e.target.value;
    setValue(v);
    if (members && members.length > 0) {
      const uptoCursor = v.slice(0, e.target.selectionStart ?? v.length);
      const match = uptoCursor.match(/@([^\s@]{0,20})$/);
      setMentionQuery(match ? match[1] : null);
    }
    if (!isTypingSent.current) emitTyping(true);
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => emitTyping(false), 1500);
  }

  function pickMention(name: string) {
    const el = textareaRef.current;
    const cursor = el?.selectionStart ?? value.length;
    const uptoCursor = value.slice(0, cursor);
    const replaced = uptoCursor.replace(/@[^\s@]{0,20}$/, `@${name} `);
    setValue(replaced + value.slice(cursor));
    setMentionQuery(null);
    el?.focus();
  }

  const mentionCandidates =
    mentionQuery !== null && members
      ? members.filter((m) => m.userId !== meId && m.user.name.toLowerCase().includes(mentionQuery.toLowerCase())).slice(0, 6)
      : [];

  function extractMentionIds(content: string): string[] {
    if (!members) return [];
    return members.filter((m) => m.userId !== meId && content.includes(`@${m.user.name}`)).map((m) => m.userId);
  }

  function clearPendingShot() {
    setPendingShot((old) => {
      if (old) URL.revokeObjectURL(old.preview);
      return null;
    });
  }

  async function submit() {
    if (pendingShot) {
      const shot = pendingShot;
      clearPendingShot();
      setUploading(true);
      const att = await uploadFile(shot.file, shot.file.name, "image/png");
      setUploading(false);
      if (!att) {
        alert("截图上传失败");
      } else {
        const dim = await imageSize(shot.file);
        if (dim) {
          att.width = dim.width;
          att.height = dim.height;
        }
        onSend({ type: "image", content: "", attachments: [att] });
      }
    }
    const content = value.trim();
    if (!content) return;
    onSend({ type: "text", content, mentionIds: extractMentionIds(content) });
    setValue("");
    setMentionQuery(null);
    setShowEmoji(false);
    if (isTypingSent.current) emitTyping(false);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      if (mentionQuery !== null) {
        setMentionQuery(null);
        return;
      }
      if (showEmoji) {
        setShowEmoji(false);
        return;
      }
    }
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void submit();
    }
  }

  async function onPickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length === 0) return;
    setUploading(true);
    for (const file of files) {
      const isImage = file.type.startsWith("image/");
      const isVideo = file.type.startsWith("video/");
      const att = await uploadFile(file, file.name, file.type || "application/octet-stream");
      if (!att) {
        alert(`${file.name} 上传失败`);
        continue;
      }
      if (isImage) {
        const dim = await imageSize(file);
        if (dim) {
          att.width = dim.width;
          att.height = dim.height;
        }
        onSend({ type: "image", content: "", attachments: [att] });
      } else if (isVideo) {
        const meta = await videoMeta(file);
        if (meta) {
          att.width = meta.width;
          att.height = meta.height;
          att.duration = meta.duration;
        }
        onSend({ type: "video", content: "", attachments: [att] });
      } else {
        onSend({ type: "file", content: "", attachments: [att] });
      }
    }
    setUploading(false);
  }

  async function toggleRecording() {
    if (recording) {
      recorderRef.current?.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "audio/mp4";
      const recorder = new MediaRecorder(stream, { mimeType });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => chunks.push(e.data);
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const duration = Math.round((Date.now() - recordStart.current) / 1000);
        if (duration < 1) return;
        const blob = new Blob(chunks, { type: mimeType });
        const ext = mimeType.includes("webm") ? "webm" : "m4a";
        setUploading(true);
        const att = await uploadFile(blob, `语音消息.${ext}`, mimeType);
        setUploading(false);
        if (!att) {
          alert("语音上传失败");
          return;
        }
        att.duration = duration;
        onSend({ type: "audio", content: "", attachments: [att] });
      };
      recorderRef.current = recorder;
      recordStart.current = Date.now();
      recorder.start();
      setRecording(true);
    } catch {
      alert("无法访问麦克风");
    }
  }

  return (
    <div className="border-t border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
      {replyTo && (
        <div className="flex items-center justify-between border-b border-zinc-100 px-4 py-2 text-sm text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
          <span className="truncate">
            引用 {replyTo.sender.name}：{replyTo.type === "text" ? replyTo.content : `[${replyTo.type}]`}
          </span>
          <button
            onClick={onCancelReply}
            className="ml-2 rounded-md p-1 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800 dark:hover:text-zinc-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {pendingShot && (
        <div className="flex items-center justify-between border-b border-zinc-100 px-4 py-2 dark:border-zinc-800">
          <div className="flex items-center gap-2 text-sm text-zinc-500 dark:text-zinc-400">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={pendingShot.preview} alt="截图预览" className="h-12 rounded border border-zinc-200 dark:border-zinc-700" />
            <span>截图预览，Enter 或点击发送</span>
          </div>
          <button
            onClick={clearPendingShot}
            className="ml-2 rounded-md p-1 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800 dark:hover:text-zinc-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      <div className="relative flex items-end gap-2 px-4 py-3">
        {mentionCandidates.length > 0 && (
          <div className="absolute bottom-full left-4 mb-1 w-56 overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-lg animate-zoom-in dark:border-zinc-700 dark:bg-zinc-800">
            {mentionCandidates.map((m) => (
              <button
                key={m.userId}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pickMention(m.user.name);
                }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-zinc-900 transition-colors hover:bg-zinc-50 dark:text-zinc-100 dark:hover:bg-zinc-700"
              >
                <Avatar name={m.user.name} avatarUrl={m.user.avatarUrl} size="xs" />
                <span className="truncate">{m.user.name}</span>
              </button>
            ))}
          </div>
        )}
        <input ref={fileRef} type="file" multiple className="hidden" onChange={onPickFile} />
        <div className="flex flex-1 items-end gap-1 rounded-2xl border border-zinc-300 bg-white px-2 py-1.5 transition-shadow focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20 dark:border-zinc-700 dark:bg-zinc-800">
          <div ref={emojiWrapRef} className="relative">
            {showEmoji && (
              <div className="absolute bottom-full left-0 z-20 mb-2 overflow-hidden rounded-xl shadow-lg animate-zoom-in">
                <EmojiPicker
                  onEmojiClick={insertEmoji}
                  getEmojiUrl={(unified) => `/emojis/${unified}.png`}
                  theme={Theme.AUTO}
                  searchPlaceHolder="搜索表情"
                  previewConfig={{ showPreview: false }}
                  skinTonesDisabled
                  lazyLoadEmojis
                  width={320}
                  height={400}
                />
              </div>
            )}
            <button
              onClick={() => setShowEmoji((v) => !v)}
              disabled={uploading || recording}
              title="表情"
              className={
                showEmoji
                  ? "rounded-lg p-1.5 text-blue-500"
                  : "rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-600 disabled:opacity-40 dark:hover:bg-zinc-700 dark:hover:text-zinc-300"
              }
            >
              <Smile className="h-4.5 w-4.5" />
            </button>
          </div>
          <button
            onClick={() => fileRef.current?.click()}
            disabled={uploading || recording}
            title="发送图片或文件"
            className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-600 disabled:opacity-40 dark:hover:bg-zinc-700 dark:hover:text-zinc-300"
          >
            <Paperclip className="h-4.5 w-4.5" />
          </button>
          <button
            onClick={toggleRecording}
            disabled={uploading}
            title={recording ? "停止并发送" : "录制语音"}
            className={
              recording
                ? "rounded-lg p-1.5 text-red-500 animate-pulse"
                : "rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-600 disabled:opacity-40 dark:hover:bg-zinc-700 dark:hover:text-zinc-300"
            }
          >
            {recording ? <Square className="h-4.5 w-4.5" /> : <Mic className="h-4.5 w-4.5" />}
          </button>
          <textarea
            ref={textareaRef}
            value={value}
            onChange={onChange}
            onKeyDown={onKeyDown}
            rows={1}
            placeholder={uploading ? "上传中…" : recording ? "录音中，点击 ■ 发送…" : "输入消息，Enter 发送，Shift+Enter 换行"}
            className="max-h-32 flex-1 resize-none bg-transparent px-1 py-1 text-sm text-zinc-900 outline-none placeholder:text-zinc-400 dark:text-zinc-100 dark:placeholder:text-zinc-500"
          />
        </div>
        <button
          onClick={() => void submit()}
          disabled={(!value.trim() && !pendingShot) || uploading}
          title="发送"
          className="rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 p-2.5 text-white shadow-sm transition-all hover:from-blue-600 hover:to-indigo-700 active:scale-95 disabled:opacity-40"
        >
          <SendHorizontal className="h-4.5 w-4.5" />
        </button>
      </div>
    </div>
  );
}
