"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, Check, ChevronRight } from "lucide-react";
import type { MessageDTO, MergedContent } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useIsTouch } from "@/lib/useIsTouch";
import { useLongPress } from "@/lib/useLongPress";
import Avatar from "@/components/Avatar";
import HoverProfileCard from "@/components/UserHoverCard";
import Lightbox from "@/components/Lightbox";
import MessageActionSheet from "@/components/MessageActionSheet";
import MessageContextMenu from "@/components/MessageContextMenu";
import MergedMessagesDialog from "@/components/MergedMessagesDialog";
import GameCard from "@/components/GameCard";
import { Textarea } from "@/components/ui/Input";

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function MergedCard({ content }: { content: string }) {
  const [showDetail, setShowDetail] = useState(false);
  let data: MergedContent | null = null;
  try {
    data = JSON.parse(content) as MergedContent;
  } catch {
    return <span>[聊天记录]</span>;
  }

  const preview = data.messages.slice(0, 3);

  return (
    <>
      <button
        onClick={() => setShowDetail(true)}
        className="flex w-64 flex-col gap-1.5 text-left"
      >
        <span className="text-sm font-medium">{data.title}</span>
        <span className="flex flex-col gap-0.5">
          {preview.map((msg, i) => (
            <span key={i} className="truncate text-xs opacity-70">
              {msg.senderName}: {msg.type === "text" ? msg.content : `[${msg.type === "image" ? "图片" : msg.type === "file" ? "文件" : msg.type === "audio" ? "语音" : "视频"}]`}
            </span>
          ))}
        </span>
        <span className="flex items-center gap-0.5 border-t border-zinc-200/60 pt-1 text-xs opacity-50 dark:border-zinc-700/60">
          聊天记录
          <ChevronRight className="h-3 w-3" />
        </span>
      </button>
      {showDetail && <MergedMessagesDialog content={content} onClose={() => setShowDetail(false)} />}
    </>
  );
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

  if (m.type === "merged") {
    return <MergedCard content={m.content} />;
  }

  if (m.type === "game") {
    return <GameCard content={m.content} />;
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
      <Textarea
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
        className="px-2 py-1"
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
  onResend,
  onDiscardFailed,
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
  onResend: () => void;
  onDiscardFailed: () => void;
}) {
  const [canRecall, setCanRecall] = useState(false);
  const [showFailMenu, setShowFailMenu] = useState(false);
  const [showSheet, setShowSheet] = useState(false);
  const [menuPos, setMenuPos] = useState<{ x: number; y: number } | null>(null);
  const isTouch = useIsTouch();

  function computeCanRecall() {
    return (
      isOwn && !m.recalledAt && !m.pending && !m.failed && Date.now() - new Date(m.createdAt).getTime() < 2 * 60 * 1000
    );
  }

  function onBubbleContextMenu(e: React.MouseEvent) {
    e.preventDefault();
    if (selecting || editing || m.pending || m.failed) return;
    if (isTouch) return;
    setCanRecall(computeCanRecall());
    setMenuPos({ x: e.clientX, y: e.clientY });
  }

  const longPress = useLongPress(() => {
    if (selecting || editing || m.pending || m.failed) return;
    setCanRecall(computeCanRecall());
    setShowSheet(true);
  });

  function jumpToOriginal() {
    if (!m.replyTo) return;
    const el = document.getElementById(`msg-${m.replyTo.id}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    const flash = getComputedStyle(document.documentElement).getPropertyValue("--highlight-flash").trim() || "rgba(59,130,246,0.18)";
    el.animate(
      [{ backgroundColor: flash }, { backgroundColor: "transparent" }],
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

  return (
    <div
      id={`msg-${m.id}`}
      className={cn("flex gap-2", isOwn ? "flex-row-reverse" : "flex-row")}
      onMouseLeave={() => setShowFailMenu(false)}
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
          {m.failed && (
            <div className={cn("relative self-center", isOwn ? "-order-1" : "order-2")}>
              <button
                onClick={() => setShowFailMenu((v) => !v)}
                title="发送失败"
                className="block rounded-full transition-transform hover:scale-110"
              >
                <AlertCircle className="h-4 w-4 text-red-500" />
              </button>
              {showFailMenu && (
                <div
                  className={cn(
                    "absolute top-full z-20 mt-1 w-28 overflow-hidden rounded-lg border border-zinc-200 bg-white py-1 shadow-lg animate-zoom-in dark:border-zinc-700 dark:bg-zinc-800",
                    isOwn ? "right-0" : "left-0"
                  )}
                >
                  <button
                    onClick={() => {
                      setShowFailMenu(false);
                      onResend();
                    }}
                    className="block w-full px-3 py-1.5 text-left text-sm text-zinc-700 transition-colors hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-700"
                  >
                    重新发送
                  </button>
                  <button
                    onClick={() => {
                      setShowFailMenu(false);
                      onDiscardFailed();
                    }}
                    className="block w-full px-3 py-1.5 text-left text-sm text-red-500 transition-colors hover:bg-red-50 dark:hover:bg-red-950/40"
                  >
                    删除消息
                  </button>
                </div>
              )}
            </div>
          )}
          <div
            onClick={selecting ? onToggleSelect : undefined}
            onContextMenu={onBubbleContextMenu}
            {...(isTouch && !selecting && !editing && !m.pending && !m.failed ? longPress : {})}
            className={cn(
              "rounded-2xl px-3 py-2 text-sm break-words shadow-sm",
              m.type === "text" && "whitespace-pre-wrap",
              isOwn
                ? "bg-gradient-to-br from-brand-from to-brand-to text-white rounded-br-sm"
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

        <div className="mt-0.5 flex items-center gap-1 text-xs text-zinc-400 dark:text-zinc-500">
          <span>{new Date(m.createdAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}</span>
          {m.editedAt && <span>已编辑</span>}
          {m.pending && <span>发送中…</span>}
          {m.failed && <span className="text-red-500">发送失败</span>}
          {isLastOwn && !m.pending && !isGroup && <span>{readByAll ? "已读" : "未读"}</span>}
          {isLastOwn && !m.pending && isGroup && (
            <button onClick={onShowReaders} className="transition-colors hover:text-zinc-600 dark:hover:text-zinc-300">
              {readCount > 0 ? `${readCount}/${otherCount} 已读` : "未读"}
            </button>
          )}
        </div>
      </div>
      {showSheet && (
        <MessageActionSheet
          message={m}
          isOwn={isOwn}
          favorited={favorited}
          canRecall={canRecall}
          onClose={() => setShowSheet(false)}
          onReact={onReact}
          onReply={onReply}
          onStartEdit={onStartEdit}
          onStartForward={onStartForward}
          onToggleFavorite={onToggleFavorite}
          onRecall={onRecall}
        />
      )}
      {menuPos && (
        <MessageContextMenu
          message={m}
          isOwn={isOwn}
          favorited={favorited}
          canRecall={canRecall}
          x={menuPos.x}
          y={menuPos.y}
          onClose={() => setMenuPos(null)}
          onReact={onReact}
          onReply={onReply}
          onStartEdit={onStartEdit}
          onStartForward={onStartForward}
          onToggleFavorite={onToggleFavorite}
          onRecall={onRecall}
        />
      )}
    </div>
  );
}
