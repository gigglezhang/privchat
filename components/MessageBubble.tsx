"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, Forward, Pencil, Reply, Smile, Star, Undo2 } from "lucide-react";
import type { MessageDTO } from "@/lib/types";
import { cn } from "@/lib/utils";
import Avatar from "@/components/Avatar";
import HoverProfileCard from "@/components/UserHoverCard";
import Lightbox from "@/components/Lightbox";

export const REACTION_EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🙏"] as const;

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

  if (m.type === "video" && att) {
    return (
      <div className="flex flex-col gap-1">
        <video
          controls
          preload="metadata"
          src={att.url}
          className="max-w-64 max-h-64 rounded-lg bg-black"
        />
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

function EditBox({
  initial,
  onSave,
  onCancel,
}: {
  initial: string;
  onSave: (content: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(initial);
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    ref.current?.focus();
    ref.current?.setSelectionRange(value.length, value.length);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function save() {
    const trimmed = value.trim();
    if (trimmed && trimmed !== initial) onSave(trimmed);
    else onCancel();
  }

  return (
    <div className="flex min-w-56 flex-col gap-1.5">
      <textarea
        ref={ref}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            save();
          }
          if (e.key === "Escape") onCancel();
        }}
        rows={2}
        className="w-full resize-none rounded-lg border border-zinc-300 bg-white px-2 py-1 text-sm text-zinc-900 outline-none focus:ring-2 focus:ring-blue-500 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
      />
      <div className="flex justify-end gap-1 text-xs">
        <button onClick={onCancel} className="rounded-md px-2 py-1 opacity-80 hover:opacity-100">
          取消
        </button>
        <button
          onClick={save}
          className="rounded-md bg-white/20 px-2 py-1 font-medium hover:bg-white/30"
        >
          保存
        </button>
      </div>
    </div>
  );
}

export default function MessageBubble({
  message: m,
  isOwn,
  meId,
  showAvatar,
  isLastOwn,
  readByAll,
  isGroup,
  readCount,
  otherCount,
  selecting,
  selected,
  favorited,
  editing,
  onToggleSelect,
  onRecall,
  onReply,
  onStartEdit,
  onSaveEdit,
  onCancelEdit,
  onReact,
  onStartForward,
  onToggleFavorite,
  onShowReaders,
}: {
  message: MessageDTO;
  isOwn: boolean;
  meId: string;
  showAvatar: boolean;
  isLastOwn: boolean;
  readByAll: boolean;
  isGroup: boolean;
  readCount: number;
  otherCount: number;
  selecting: boolean;
  selected: boolean;
  favorited: boolean;
  editing: boolean;
  onToggleSelect: () => void;
  onRecall: () => void;
  onReply: () => void;
  onStartEdit: () => void;
  onSaveEdit: (content: string) => void;
  onCancelEdit: () => void;
  onReact: (emoji: string) => void;
  onStartForward: () => void;
  onToggleFavorite: () => void;
  onShowReaders: () => void;
}) {
  const [hover, setHover] = useState(false);
  const [canRecall, setCanRecall] = useState(false);
  const [showReactions, setShowReactions] = useState(false);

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

  const reactionGroups = Object.entries(
    m.reactions.reduce<Record<string, { count: number; mine: boolean }>>((acc, r) => {
      acc[r.emoji] ??= { count: 0, mine: false };
      acc[r.emoji].count += 1;
      if (r.userId === meId) acc[r.emoji].mine = true;
      return acc;
    }, {})
  );

  const toolBtn =
    "rounded-md p-1.5 text-zinc-400 transition-colors hover:bg-zinc-200 hover:text-zinc-600 dark:hover:bg-zinc-700 dark:hover:text-zinc-300";

  return (
    <div
      id={`msg-${m.id}`}
      className={cn("flex gap-2 group", isOwn ? "flex-row-reverse" : "flex-row")}
      onMouseEnter={onEnter}
      onMouseLeave={() => {
        setHover(false);
        setShowReactions(false);
      }}
    >
      {selecting && (
        <button
          onClick={onToggleSelect}
          className={cn(
            "mt-2 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors",
            selected
              ? "border-blue-500 bg-blue-500 text-white"
              : "border-zinc-300 bg-white dark:border-zinc-600 dark:bg-zinc-800"
          )}
        >
          {selected && <Check className="h-3 w-3" />}
        </button>
      )}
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
          {hover && !m.pending && !selecting && !editing && (
            <div className={cn("relative flex gap-0.5 animate-fade-in", isOwn && "order-2")}>
              <div className="relative">
                <button
                  onClick={() => setShowReactions((v) => !v)}
                  title="表情回应"
                  className={toolBtn}
                >
                  <Smile className="h-3.5 w-3.5" />
                </button>
                {showReactions && (
                  <div
                    className={cn(
                      "absolute bottom-full z-20 mb-1 flex gap-0.5 rounded-full border border-zinc-200 bg-white px-1.5 py-1 shadow-lg animate-zoom-in dark:border-zinc-700 dark:bg-zinc-800",
                      isOwn ? "right-0" : "left-0"
                    )}
                  >
                    {REACTION_EMOJIS.map((emoji) => (
                      <button
                        key={emoji}
                        onClick={() => {
                          onReact(emoji);
                          setShowReactions(false);
                        }}
                        className="rounded-full p-0.5 text-base transition-transform hover:scale-125"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <button onClick={onReply} title="引用" className={toolBtn}>
                <Reply className="h-3.5 w-3.5" />
              </button>
              {isOwn && m.type === "text" && (
                <button onClick={onStartEdit} title="编辑" className={toolBtn}>
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              )}
              <button onClick={onStartForward} title="转发" className={toolBtn}>
                <Forward className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={onToggleFavorite}
                title={favorited ? "取消收藏" : "收藏"}
                className={cn(toolBtn, favorited && "text-amber-500 hover:text-amber-600")}
              >
                <Star className={cn("h-3.5 w-3.5", favorited && "fill-amber-500")} />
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
            onClick={selecting ? onToggleSelect : undefined}
            className={cn(
              "rounded-2xl px-3 py-2 text-sm break-words shadow-sm",
              m.type === "text" && "whitespace-pre-wrap",
              isOwn
                ? "bg-gradient-to-br from-blue-500 to-indigo-600 text-white rounded-br-sm"
                : "bg-white border border-zinc-200 text-zinc-900 rounded-bl-sm dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-100",
              m.pending && "opacity-60",
              selecting && "cursor-pointer",
              selecting && selected && "ring-2 ring-blue-400",
              !isOwn && m.mentionIds?.includes(meId) && "ring-2 ring-amber-400 bg-amber-50 dark:bg-amber-950/40"
            )}
          >
            {editing ? (
              <EditBox initial={m.content} onSave={onSaveEdit} onCancel={onCancelEdit} />
            ) : (
              <MessageContent message={m} isOwn={isOwn} />
            )}
          </div>
        </div>

        {reactionGroups.length > 0 && (
          <div className={cn("mt-1 flex flex-wrap gap-1", isOwn && "justify-end")}>
            {reactionGroups.map(([emoji, g]) => (
              <button
                key={emoji}
                onClick={() => onReact(emoji)}
                className={cn(
                  "flex items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-xs transition-colors",
                  g.mine
                    ? "border-blue-400 bg-blue-50 text-blue-600 dark:border-blue-600 dark:bg-blue-950/50 dark:text-blue-300"
                    : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
                )}
              >
                <span>{emoji}</span>
                <span>{g.count}</span>
              </button>
            ))}
          </div>
        )}

        <div className="mt-0.5 flex items-center gap-1 text-[10px] text-zinc-400 dark:text-zinc-500">
          <span>{new Date(m.createdAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}</span>
          {m.editedAt && <span>已编辑</span>}
          {m.pending && <span>发送中…</span>}
          {isLastOwn && !m.pending && !isGroup && <span>{readByAll ? "已读" : "未读"}</span>}
          {isLastOwn && !m.pending && isGroup && (
            <button onClick={onShowReaders} className="transition-colors hover:text-zinc-600 dark:hover:text-zinc-300">
              {readCount > 0 ? `${readCount}/${otherCount} 已读` : "未读"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
