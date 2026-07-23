"use client";

import { useState } from "react";
import type { MessageDTO } from "@/lib/types";
import { cn } from "@/lib/utils";

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function MessageContent({ message: m }: { message: MessageDTO }) {
  const att = m.attachments[0];

  if (m.type === "image" && att) {
    return (
      <a href={att.url} target="_blank" rel="noreferrer">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={att.url}
          alt={att.fileName}
          className="max-w-64 max-h-64 rounded-lg object-cover"
          loading="lazy"
        />
      </a>
    );
  }

  if (m.type === "audio" && att) {
    return (
      <div className="flex flex-col gap-1 min-w-48">
        <audio controls src={att.url} className="h-8 max-w-64" />
        {att.duration != null && <span className="text-xs opacity-70">{att.duration}″</span>}
      </div>
    );
  }

  if (m.type === "file" && att) {
    return (
      <a href={att.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 hover:underline">
        <span className="text-xl">📄</span>
        <span>
          <span className="block max-w-56 truncate">{att.fileName}</span>
          <span className="text-xs opacity-70">{formatSize(att.size)}</span>
        </span>
      </a>
    );
  }

  return <>{m.content}</>;
}

export default function MessageBubble({
  message: m,
  isOwn,
  showAvatar,
  isLastOwn,
  readByAll,
  onRecall,
  onReply,
}: {
  message: MessageDTO;
  isOwn: boolean;
  showAvatar: boolean;
  isLastOwn: boolean;
  readByAll: boolean;
  onRecall: () => void;
  onReply: () => void;
}) {
  const [hover, setHover] = useState(false);
  const [canRecall, setCanRecall] = useState(false);

  function onEnter() {
    setHover(true);
    setCanRecall(
      isOwn && !m.recalledAt && !m.pending && Date.now() - new Date(m.createdAt).getTime() < 2 * 60 * 1000
    );
  }

  function jumpToOriginal() {
    if (!m.replyTo) return;
    const el = document.getElementById(`msg-${m.replyTo.id}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.animate(
      [{ backgroundColor: "rgba(59,130,246,0.18)" }, { backgroundColor: "transparent" }],
      { duration: 1200 }
    );
  }

  if (m.recalledAt) {
    return (
      <p id={`msg-${m.id}`} className="text-center text-xs text-zinc-400">
        {isOwn ? "你" : m.sender.name} 撤回了一条消息
      </p>
    );
  }

  return (
    <div
      id={`msg-${m.id}`}
      className={cn("flex gap-2 group", isOwn ? "flex-row-reverse" : "flex-row")}
      onMouseEnter={onEnter}
      onMouseLeave={() => setHover(false)}
    >
      {showAvatar ? (
        <div className="h-8 w-8 shrink-0 rounded-full bg-zinc-300 flex items-center justify-center text-xs text-zinc-600">
          {m.sender.name.slice(0, 1)}
        </div>
      ) : (
        <div className="w-8 shrink-0" />
      )}

      <div className={cn("max-w-[65%] flex flex-col", isOwn ? "items-end" : "items-start")}>
        {showAvatar && <span className="mb-0.5 text-xs text-zinc-400">{m.sender.name}</span>}

        {m.replyTo && (
          <div
            onClick={jumpToOriginal}
            title="跳转到原消息"
            className="mb-1 rounded-lg bg-zinc-200/70 px-2 py-1 text-xs text-zinc-500 max-w-full truncate cursor-pointer hover:bg-zinc-300/70"
          >
            引用 {m.replyTo.sender.name}：{m.replyTo.recalledAt ? "消息已撤回" : m.replyTo.type === "text" ? m.replyTo.content : `[${m.replyTo.type}]`}
          </div>
        )}

        <div className="flex items-center gap-1">
          {hover && !m.pending && (
            <div className={cn("flex gap-1 text-xs text-zinc-400", isOwn && "order-2")}>
              <button onClick={onReply} className="hover:text-zinc-600">引用</button>
              {canRecall && <button onClick={onRecall} className="hover:text-red-500">撤回</button>}
            </div>
          )}
          <div
            className={cn(
              "rounded-2xl px-3 py-2 text-sm break-words",
              m.type === "text" && "whitespace-pre-wrap",
              isOwn ? "bg-blue-600 text-white rounded-br-sm" : "bg-white border rounded-bl-sm",
              m.pending && "opacity-60"
            )}
          >
            <MessageContent message={m} />
          </div>
        </div>

        <div className="mt-0.5 flex items-center gap-1 text-[10px] text-zinc-400">
          <span>{new Date(m.createdAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}</span>
          {m.pending && <span>发送中…</span>}
          {isLastOwn && !m.pending && <span>{readByAll ? "已读" : "未读"}</span>}
        </div>
      </div>
    </div>
  );
}
