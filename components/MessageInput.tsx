"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Paperclip, Mic, Square, Smile, X, Gamepad2, Spade, Scissors, Eye } from "lucide-react";
import type { EmojiClickData } from "emoji-picker-react";
import { Theme } from "emoji-picker-react";
import { getSocket } from "@/lib/socket";
import type { AttachmentDTO, MessageDTO } from "@/lib/types";
import Avatar from "@/components/Avatar";
import { toast } from "@/components/Toast";
import IconButton from "@/components/ui/IconButton";
import EmojiEditable, { type EmojiEditableHandle } from "@/components/EmojiEditable";
import ScreenshotCropper from "@/components/ScreenshotCropper";
import { useIsDark } from "@/lib/useIsDark";
import { getDraft, setDraft, getInputHeight, setInputHeight } from "@/lib/uiCache";
import { renderEmojis } from "@/lib/emoji";
import { cn } from "@/lib/utils";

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
  onHeightChange,
}: {
  conversationId: string;
  members?: { userId: string; user: { id: string; name: string; avatarUrl?: string | null } }[];
  meId?: string;
  replyTo: MessageDTO | null;
  onCancelReply: () => void;
  onSend: (payload: { type: string; content: string; attachments?: AttachmentDTO[]; mentionIds?: string[] }) => void;
  onHeightChange?: () => void;
}) {
  const [value, setValue] = useState(() => getDraft(conversationId));
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [showEmoji, setShowEmoji] = useState(false);
  const editableRef = useRef<EmojiEditableHandle>(null);
  const emojiWrapRef = useRef<HTMLDivElement>(null);
  const [inputHeight, setInputHeightState] = useState<number | null>(() =>
    typeof window === "undefined" ? null : getInputHeight()
  );
  const [dragging, setDragging] = useState(false);
  const dragState = useRef<{ startY: number; startHeight: number } | null>(null);
  const editableWrapRef = useRef<HTMLDivElement>(null);
  const [uploading, setUploading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [pendingShot, setPendingShot] = useState<{ file: File; preview: string } | null>(null);
  const [shotSource, setShotSource] = useState<{ file: File; url: string } | null>(null);
  const isDark = useIsDark();
  const fileRef = useRef<HTMLInputElement>(null);
  const typingTimer = useRef<NodeJS.Timeout | null>(null);
  const isTypingSent = useRef(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordStart = useRef(0);
  const [startingGame, setStartingGame] = useState(false);
  const [showGames, setShowGames] = useState(false);
  const gamesWrapRef = useRef<HTMLDivElement>(null);

  const GAME_LIST = [
    { type: "draw-guess", name: "你画我猜", desc: "轮流作画，抢答猜词", icon: <Gamepad2 /> },
    { type: "doudizhu", name: "斗地主", desc: "三人抢地主，赢欢乐豆", icon: <Spade /> },
    { type: "spy", name: "谁是卧底", desc: "描述你的词，找出卧底", icon: <Eye /> },
  ];

  async function startGame(gameType: string) {
    if (startingGame) return;
    setShowGames(false);
    setStartingGame(true);
    try {
      const res = await fetch("/api/games/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId, gameType }),
      });
      const data = (await res.json().catch(() => null)) as { gameId?: string } | null;
      if (!res.ok || !data?.gameId) {
        toast.error("发起游戏失败");
        return;
      }
      const ticketRes = await fetch(`/api/games/session/${data.gameId}/ticket`, { method: "POST" });
      const ticketData = (await ticketRes.json().catch(() => null)) as { url?: string } | null;
      if (!ticketRes.ok || !ticketData?.url) {
        toast.error("获取游戏链接失败");
        return;
      }
      window.open(ticketData.url, "_blank", "noopener");
    } catch {
      toast.error("发起游戏失败");
    } finally {
      setStartingGame(false);
    }
  }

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
    setDraft(conversationId, value);
  }, [conversationId, value]);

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

  useEffect(() => {
    if (!showGames) return;
    function onDown(e: MouseEvent) {
      if (gamesWrapRef.current && !gamesWrapRef.current.contains(e.target as Node)) {
        setShowGames(false);
      }
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [showGames]);

  const MIN_INPUT_H = 40;
  const maxInputH = () => Math.max(160, Math.round(window.innerHeight * 0.5));

  function startHeightDrag(e: React.PointerEvent) {
    e.preventDefault();
    const current = editableWrapRef.current?.getBoundingClientRect().height ?? 40;
    dragState.current = { startY: e.clientY, startHeight: current };
    setDragging(true);
    const onMove = (ev: PointerEvent) => {
      const st = dragState.current;
      if (!st) return;
      const next = Math.min(maxInputH(), Math.max(MIN_INPUT_H, st.startHeight + (st.startY - ev.clientY)));
      setInputHeightState(next);
    };
    const onUp = () => {
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", onUp);
      dragState.current = null;
      setDragging(false);
      const h = editableWrapRef.current?.getBoundingClientRect().height ?? null;
      setInputHeight(h);
      onHeightChange?.();
    };
    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerup", onUp);
  }

  function resetInputHeight() {
    setInputHeightState(null);
    setInputHeight(null);
    onHeightChange?.();
  }

  function insertEmoji(data: EmojiClickData) {
    editableRef.current?.insertEmoji(data.emoji, data.unified);
    setMentionQuery(null);
  }

  function emitTyping(isTyping: boolean) {
    getSocket().emit("typing", { conversationId, isTyping });
    isTypingSent.current = isTyping;
  }

  function onEditableChange(text: string, uptoCaret: string) {
    setValue(text);
    if (members && members.length > 0) {
      const match = uptoCaret.match(/@([^\s@]{0,20})$/);
      setMentionQuery(match ? match[1] : null);
    }
    if (!isTypingSent.current) emitTyping(true);
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => emitTyping(false), 1500);
  }

  function pickMention(name: string) {
    editableRef.current?.replaceMention(name);
    setMentionQuery(null);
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

  function closeShotSource() {
    setShotSource((old) => {
      if (old) URL.revokeObjectURL(old.url);
      return null;
    });
  }

  async function startScreenshot() {
    const tauri = await import("@tauri-apps/api/core").catch(() => null);
    if (tauri?.isTauri()) {
      try {
        await tauri.invoke("request_screenshot");
      } catch {
        toast.error("截图失败");
      }
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      toast.error("当前环境不支持截图，需通过 https 或 localhost 访问");
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
    } catch {
      return;
    }
    try {
      const video = document.createElement("video");
      video.srcObject = stream;
      video.muted = true;
      video.playsInline = true;
      await video.play();
      await new Promise<void>((resolve) => {
        if (typeof video.requestVideoFrameCallback === "function") {
          video.requestVideoFrameCallback(() => resolve());
        } else {
          setTimeout(resolve, 100);
        }
      });
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx || canvas.width === 0 || canvas.height === 0) {
        toast.error("截图失败");
        return;
      }
      ctx.drawImage(video, 0, 0);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) {
        toast.error("截图失败");
        return;
      }
      const file = new File([blob], `截图-${Date.now()}.png`, { type: "image/png" });
      setShotSource((old) => {
        if (old) URL.revokeObjectURL(old.url);
        return { file, url: URL.createObjectURL(blob) };
      });
    } catch {
      toast.error("截图失败");
    } finally {
      stream.getTracks().forEach((t) => t.stop());
    }
  }

  async function onCropConfirm(rect: { x: number; y: number; width: number; height: number }) {
    const src = shotSource;
    closeShotSource();
    if (!src) return;
    try {
      const bmp = await createImageBitmap(src.file);
      const canvas = document.createElement("canvas");
      canvas.width = rect.width;
      canvas.height = rect.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(bmp, rect.x, rect.y, rect.width, rect.height, 0, 0, rect.width, rect.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) return;
      const file = new File([blob], src.file.name, { type: "image/png" });
      setPendingShot((old) => {
        if (old) URL.revokeObjectURL(old.preview);
        return { file, preview: URL.createObjectURL(blob) };
      });
    } catch {
      toast.error("截图失败");
    }
  }

  async function submit() {
    if (pendingShot) {
      const shot = pendingShot;
      clearPendingShot();
      setUploading(true);
      const att = await uploadFile(shot.file, shot.file.name, "image/png");
      setUploading(false);
      if (!att) {
        toast.error("截图上传失败");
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
        toast.error(`${file.name} 上传失败`);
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
          toast.error("语音上传失败");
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
      toast.error("无法访问麦克风");
    }
  }

  return (
    <div ref={emojiWrapRef} className="relative border-t border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
      <div
        className="group absolute -top-1 left-0 right-0 z-10 flex h-2 cursor-row-resize items-start justify-center"
        onPointerDown={startHeightDrag}
        onDoubleClick={resetInputHeight}
        title="拖拽调整输入区高度，双击复原"
      >
        <div
          className={cn(
            "mt-0.5 h-1 w-10 rounded-full bg-zinc-300 opacity-0 transition-opacity group-hover:opacity-100 dark:bg-zinc-600",
            dragging && "opacity-100 bg-blue-500 dark:bg-blue-500"
          )}
        />
      </div>
      {replyTo && (
        <div className="flex items-center justify-between border-b border-zinc-100 px-4 py-2 text-sm text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
          <span className="truncate">
            引用 {replyTo.sender.name}：{replyTo.type === "text" ? renderEmojis(replyTo.content) : `[${replyTo.type}]`}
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
      {showEmoji && (
        <div className="absolute bottom-full left-3 z-20 mb-2 md:left-4">
          <div className="overflow-hidden rounded-xl border border-zinc-200 shadow-lg animate-zoom-in dark:border-zinc-700">
            <EmojiPicker
              onEmojiClick={insertEmoji}
              getEmojiUrl={(unified) => `/emojis/${unified}.png`}
              theme={isDark ? Theme.DARK : Theme.LIGHT}
              searchPlaceHolder="搜索表情"
              previewConfig={{ showPreview: false }}
              skinTonesDisabled
              lazyLoadEmojis
              width={typeof window === "undefined" ? 320 : Math.min(320, window.innerWidth - 24)}
              height={400}
            />
          </div>
        </div>
      )}
      <div className="relative flex flex-col px-3 py-3 md:px-4">
        {mentionCandidates.length > 0 && (
          <div className="absolute bottom-full left-3 mb-1 max-h-60 w-56 max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-xl border border-zinc-200 bg-white shadow-lg animate-zoom-in dark:border-zinc-700 dark:bg-zinc-800 md:left-4">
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
        <div className="flex flex-1 flex-col rounded-2xl border border-zinc-300 bg-white px-2 pt-1.5 pb-1 transition-shadow focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20 dark:border-zinc-700 dark:bg-zinc-800">
          <div ref={editableWrapRef} className="min-w-0 flex-1">
            <EmojiEditable
              ref={editableRef}
              value={value}
              onChange={onEditableChange}
              onKeyDown={onKeyDown}
              height={inputHeight}
              minHeight={66}
              maxHeight={128}
              placeholder={uploading ? "上传中…" : recording ? "录音中，点击 ■ 发送…" : "输入消息，Enter 发送，Shift+Enter 换行"}
            />
          </div>
          <div className="flex items-center gap-0.5 md:gap-1">
          <div className="relative">
            <IconButton
              icon={<Smile />}
              title="表情"
              active={showEmoji}
              disabled={uploading || recording}
              onClick={() => setShowEmoji((v) => !v)}
              className="p-1.5"
            />
          </div>
          <IconButton
            icon={<Paperclip />}
            title="发送图片或文件"
            disabled={uploading || recording}
            onClick={() => fileRef.current?.click()}
            className="p-1.5"
          />
          <IconButton
            icon={<Scissors />}
            title="截图"
            disabled={uploading || recording}
            onClick={() => void startScreenshot()}
            className="p-1.5"
          />
          <IconButton
            icon={recording ? <Square /> : <Mic />}
            title={recording ? "停止并发送" : "录制语音"}
            disabled={uploading}
            onClick={toggleRecording}
            className={recording ? "p-1.5 text-red-500 animate-pulse hover:bg-transparent hover:text-red-500 dark:hover:bg-transparent" : "p-1.5"}
          />
          <div ref={gamesWrapRef} className="relative">
            {showGames && (
              <div className="absolute bottom-full left-0 z-20 mb-2 w-56 overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-lg animate-zoom-in dark:border-zinc-700 dark:bg-zinc-800">
                <p className="border-b border-zinc-100 px-3 py-2 text-xs text-zinc-400 dark:border-zinc-700 dark:text-zinc-500">
                  选择游戏
                </p>
                {GAME_LIST.map((g) => (
                  <button
                    key={g.type}
                    disabled={startingGame}
                    onClick={() => void startGame(g.type)}
                    className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-zinc-100 disabled:opacity-50 dark:hover:bg-zinc-700/60"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-r from-brand-from to-brand-to text-white [&>svg]:h-5 [&>svg]:w-5">
                      {g.icon}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-zinc-800 dark:text-zinc-100">
                        {g.name}
                      </span>
                      <span className="block truncate text-xs text-zinc-400 dark:text-zinc-500">
                        {g.desc}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            )}
            <IconButton
              icon={<Gamepad2 />}
              title="发起游戏"
              active={showGames}
              disabled={uploading || recording || startingGame}
              onClick={() => setShowGames((v) => !v)}
              className="p-1.5"
            />
          </div>
          <button
            onClick={() => void submit()}
            disabled={(!value.trim() && !pendingShot) || uploading}
            title="发送"
            className="ml-auto rounded-lg bg-gradient-to-br from-brand-from to-brand-to px-3 py-1.5 text-sm text-white shadow-sm transition-all hover:from-brand-from-hover hover:to-brand-to-hover active:scale-95 disabled:opacity-40"
          >
            发送
          </button>
          </div>
        </div>
      </div>
      {shotSource && (
        <ScreenshotCropper
          imgUrl={shotSource.url}
          onConfirm={(rect) => void onCropConfirm(rect)}
          onCancel={closeShotSource}
        />
      )}
    </div>
  );
}
