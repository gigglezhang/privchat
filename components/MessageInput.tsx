"use client";

import { useEffect, useRef, useState } from "react";
import { getSocket } from "@/lib/socket";
import type { AttachmentDTO, MessageDTO } from "@/lib/types";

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

export default function MessageInput({
  conversationId,
  replyTo,
  onCancelReply,
  onSend,
}: {
  conversationId: string;
  replyTo: MessageDTO | null;
  onCancelReply: () => void;
  onSend: (payload: { type: string; content: string; attachments?: AttachmentDTO[] }) => void;
}) {
  const [value, setValue] = useState("");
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

  function emitTyping(isTyping: boolean) {
    getSocket().emit("typing", { conversationId, isTyping });
    isTypingSent.current = isTyping;
  }

  function onChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    setValue(e.target.value);
    if (!isTypingSent.current) emitTyping(true);
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => emitTyping(false), 1500);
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
    onSend({ type: "text", content });
    setValue("");
    if (isTypingSent.current) emitTyping(false);
  }

  function onKeyDown(e: React.KeyboardEvent) {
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
    <div className="border-t bg-white">
      {replyTo && (
        <div className="flex items-center justify-between border-b px-4 py-2 text-sm text-zinc-500">
          <span className="truncate">
            引用 {replyTo.sender.name}：{replyTo.type === "text" ? replyTo.content : `[${replyTo.type}]`}
          </span>
          <button onClick={onCancelReply} className="ml-2 text-zinc-400 hover:text-zinc-600">✕</button>
        </div>
      )}
      {pendingShot && (
        <div className="flex items-center justify-between border-b px-4 py-2">
          <div className="flex items-center gap-2 text-sm text-zinc-500">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={pendingShot.preview} alt="截图预览" className="h-12 rounded border" />
            <span>截图预览，Enter 或点击发送</span>
          </div>
          <button onClick={clearPendingShot} className="ml-2 text-zinc-400 hover:text-zinc-600">✕</button>
        </div>
      )}
      <div className="flex items-end gap-2 px-4 py-3">
        <input ref={fileRef} type="file" multiple className="hidden" onChange={onPickFile} />
        <button
          onClick={() => fileRef.current?.click()}
          disabled={uploading || recording}
          title="发送图片或文件"
          className="rounded-xl border px-3 py-2 text-zinc-500 hover:bg-zinc-50 disabled:opacity-40"
        >
          📎
        </button>
        <button
          onClick={toggleRecording}
          disabled={uploading}
          title={recording ? "停止并发送" : "录制语音"}
          className={`rounded-xl border px-3 py-2 hover:bg-zinc-50 disabled:opacity-40 ${recording ? "text-red-500 border-red-300 animate-pulse" : "text-zinc-500"}`}
        >
          {recording ? "■ 停止" : "🎤"}
        </button>
        <textarea
          value={value}
          onChange={onChange}
          onKeyDown={onKeyDown}
          rows={1}
          placeholder={uploading ? "上传中…" : "输入消息，Enter 发送，Shift+Enter 换行"}
          className="flex-1 resize-none rounded-xl border px-3 py-2 outline-none focus:ring-2 focus:ring-blue-500 max-h-32"
        />
        <button
          onClick={() => void submit()}
          disabled={(!value.trim() && !pendingShot) || uploading}
          className="rounded-xl bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 disabled:opacity-40"
        >
          发送
        </button>
      </div>
    </div>
  );
}
