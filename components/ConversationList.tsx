"use client";

import type { ConversationDTO } from "@/lib/types";
import { cn } from "@/lib/utils";
import Avatar from "@/components/Avatar";
import HoverProfileCard from "@/components/UserHoverCard";

function formatTime(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return d.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
  return d.toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" });
}

function preview(c: ConversationDTO, meId: string) {
  const m = c.lastMessage;
  if (!m) return "暂无消息";
  if (m.type === "system") return m.content;
  if (m.recalledAt) return `${m.sender.id === meId ? "你" : m.sender.name} 撤回了一条消息`;
  const prefix = c.type === "group" && m.sender.id !== meId ? `${m.sender.name}: ` : "";
  if (m.type === "image") return `${prefix}[图片]`;
  if (m.type === "file") return `${prefix}[文件] ${m.attachments?.[0]?.fileName ?? ""}`;
  if (m.type === "audio") return `${prefix}[语音]`;
  return prefix + m.content;
}

export default function ConversationList({
  conversations,
  activeId,
  online,
  meId,
  onSelect,
}: {
  conversations: ConversationDTO[];
  activeId: string | null;
  online: Set<string>;
  meId: string;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="flex-1 overflow-y-auto py-1">
      {conversations.length === 0 && (
        <p className="p-4 text-sm text-zinc-400 dark:text-zinc-500 text-center">还没有会话，点击右上角图标发起新聊天</p>
      )}
      {conversations.map((c) => {
        const isOnline = c.type === "dm" && c.peer ? online.has(c.peer.id) : false;
        const active = activeId === c.id;
        return (
          <button
            key={c.id}
            onClick={() => onSelect(c.id)}
            className={cn(
              "relative w-full flex items-center gap-3 px-4 py-3 text-left transition-colors",
              "hover:bg-zinc-50 dark:hover:bg-zinc-800/60",
              active && "bg-blue-50 hover:bg-blue-50 dark:bg-blue-950/40 dark:hover:bg-blue-950/40"
            )}
          >
            {active && <span className="absolute left-0 top-2 bottom-2 w-0.5 rounded-full bg-blue-600" />}
            <div className="relative shrink-0">
              {c.type === "dm" && c.peer ? (
                <HoverProfileCard userId={c.peer.id} online={isOnline} fallback={{ name: c.peer.name, avatarUrl: c.peer.avatarUrl }}>
                  <span className="block">
                    {c.peer.avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={c.peer.avatarUrl} alt={c.peer.name} className="h-10 w-10 rounded-full object-cover" />
                    ) : (
                      <Avatar name={c.peer.name} size="md" />
                    )}
                  </span>
                </HoverProfileCard>
              ) : c.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={c.avatarUrl} alt={c.name ?? "群头像"} className="h-10 w-10 rounded-full object-cover" />
              ) : (
                <Avatar name="群" size="md" />
              )}
              {isOnline && (
                <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full bg-green-500 border-2 border-white dark:border-zinc-900" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-medium truncate text-zinc-900 dark:text-zinc-100">{c.name}</span>
                {c.lastMessage && (
                  <span className="text-xs text-zinc-400 dark:text-zinc-500 shrink-0">{formatTime(c.lastMessage.createdAt)}</span>
                )}
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="flex-1 truncate text-sm text-zinc-500 dark:text-zinc-400">
                  {c.hasMention && c.unreadCount > 0 && <span className="text-red-500">[有人@我] </span>}
                  {preview(c, meId)}
                </span>
                {c.unreadCount > 0 && (
                  <span className="shrink-0 rounded-full bg-red-500 px-1.5 py-0.5 text-xs text-white min-w-5 text-center leading-none">
                    {c.unreadCount > 99 ? "99+" : c.unreadCount}
                  </span>
                )}
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}
