"use client";

import { useState } from "react";
import Link from "next/link";
import { Reply, Undo2 } from "lucide-react";
import type { MessageDTO } from "@/lib/types";
import { cn } from "@/lib/utils";
import Avatar from "@/components/Avatar";
import HoverProfileCard from "@/components/UserHoverCard";
import Lightbox from "@/components/Lightbox";

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function MessageContent({ message: m, isOwn }: { message: MessageDTO; isOwn: boolean }) {
  const [lightbox, setLightbox] = useState(false);
  const att = m.attachments[0];

  if (m.type === "image" && att) {
    return (
      <>
        <button onClick={() => setLightbox(true)} className="block cursor-zoom-in">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={att.url}
            alt={att.fileName}
            className="max-w-64 max-h-64 rounded-lg object-cover"
            loading="lazy"
          />
        </button>
        {lightbox && <Lightbox url={att.url} name={att.fileName} onClose={() => setLightbox(false)} />}
      </>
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

  return (
    <>
      {m.content.split(/(@[^\s@]+)/g).map((seg, i) =>
        seg.startsWith("@") ? (
          <span key={i} className={isOwn ? "font-semibold underline" : "font-medium text-blue-600 dark:text-blue-400"}>
            {seg}
          </span>
        ) : (
          <span key={i}>{seg}</span>
        )
      )}
    </>
  );
}

export default function MessageBubble({
  message: m,
  isOwn,
  meId,
  showAvatar,
  isLastOwn,
  readByAll,
  onRecall,
  onReply,
}: {
  message: MessageDTO;
  isOwn: boolean;
  meId: string;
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

  if (m.type === "system") {
    return (
      <p id={`msg-${m.id}`} className="text-center text-xs text-zinc-400 dark:text-zinc-500">
        {m.content}
      </p>
    );
  }

  if (m.recalledAt) {
    return (
      <p id={`msg-${m.id}`} className="text-center text-xs text-zinc-400 dark:text-zinc-500">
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
        <HoverProfileCard userId={m.senderId} isSelf={isOwn} fallback={{ name: m.sender.name, avatarUrl: m.sender.avatarUrl }}>
          <Link href={`/users/${m.senderId}`} title="查看资料" className="block shrink-0">
            <Avatar name={m.sender.name} avatarUrl={m.sender.avatarUrl} size="sm" />
          </Link>
        </HoverProfileCard>
      ) : (
        <div className="w-8 shrink-0" />
      )}

      <div className={cn("max-w-[65%] flex flex-col", isOwn ? "items-end" : "items-start")}>
        {showAvatar && <span className="mb-0.5 text-xs text-zinc-400 dark:text-zinc-500">{m.sender.name}</span>}

        {m.replyTo && (
          <div
            onClick={jumpToOriginal}
            title="跳转到原消息"
            className="mb-1 max-w-full cursor-pointer truncate rounded-lg bg-zinc-200/70 px-2 py-1 text-xs text-zinc-500 transition-colors hover:bg-zinc-300/70 dark:bg-zinc-700/50 dark:text-zinc-400 dark:hover:bg-zinc-700"
          >
            引用 {m.replyTo.sender.name}：{m.replyTo.recalledAt ? "消息已撤回" : m.replyTo.type === "text" ? m.replyTo.content : `[${m.replyTo.type}]`}
          </div>
        )}

        <div className="flex items-center gap-1">
          {hover && !m.pending && (
            <div className={cn("flex gap-0.5 animate-fade-in", isOwn && "order-2")}>
              <button
                onClick={onReply}
                title="引用"
                className="rounded-md p-1.5 text-zinc-400 transition-colors hover:bg-zinc-200 hover:text-zinc-600 dark:hover:bg-zinc-700 dark:hover:text-zinc-300"
              >
                <Reply className="h-3.5 w-3.5" />
              </button>
              {canRecall && (
                <button
                  onClick={onRecall}
                  title="撤回"
                  className="rounded-md p-1.5 text-zinc-400 transition-colors hover:bg-red-100 hover:text-red-500 dark:hover:bg-red-950/50"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
          <div
            className={cn(
              "rounded-2xl px-3 py-2 text-sm break-words shadow-sm",
              m.type === "text" && "whitespace-pre-wrap",
              isOwn
                ? "bg-gradient-to-br from-blue-500 to-indigo-600 text-white rounded-br-sm"
                : "bg-white border border-zinc-200 text-zinc-900 rounded-bl-sm dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-100",
              m.pending && "opacity-60",
              !isOwn && m.mentionIds?.includes(meId) && "ring-2 ring-amber-400 bg-amber-50 dark:bg-amber-950/40"
            )}
          >
            <MessageContent message={m} isOwn={isOwn} />
          </div>
        </div>

        <div className="mt-0.5 flex items-center gap-1 text-[10px] text-zinc-400 dark:text-zinc-500">
          <span>{new Date(m.createdAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}</span>
          {m.pending && <span>发送中…</span>}
          {isLastOwn && !m.pending && <span>{readByAll ? "已读" : "未读"}</span>}
        </div>
      </div>
    </div>
  );
}
