"use client";

import { useRef, useState } from "react";
import { getSocket } from "@/lib/socket";
import type { AttachmentDTO, MessageDTO } from "@/lib/types";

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
  const fileRef = useRef<HTMLInputElement>(null);
  const typingTimer = useRef<NodeJS.Timeout | null>(null);
  const isTypingSent = useRef(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordStart = useRef(0);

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

  function submit() {
    const content = value.trim();
    if (!content) return;
    onSend({ type: "text", content });
    setValue("");
    if (isTypingSent.current) emitTyping(false);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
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
          onClick={submit}
          disabled={!value.trim() || uploading}
          className="rounded-xl bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 disabled:opacity-40"
        >
          发送
        </button>
      </div>
    </div>
  );
}
