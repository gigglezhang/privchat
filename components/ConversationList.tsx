"use client";

import type { ConversationDTO } from "@/lib/types";
import { cn } from "@/lib/utils";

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
    <div className="flex-1 overflow-y-auto">
      {conversations.length === 0 && (
        <p className="p-4 text-sm text-zinc-400 text-center">还没有会话，点击右上角「新聊天」</p>
      )}
      {conversations.map((c) => {
        const isOnline = c.type === "dm" && c.peer ? online.has(c.peer.id) : false;
        return (
          <button
            key={c.id}
            onClick={() => onSelect(c.id)}
            className={cn(
              "w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-zinc-50",
              activeId === c.id && "bg-blue-50 hover:bg-blue-50"
            )}
          >
            <div className="relative shrink-0">
              <div className="h-10 w-10 rounded-full bg-zinc-300 flex items-center justify-center text-zinc-600 font-medium">
                {c.type === "group" ? "群" : (c.name ?? "?").slice(0, 1)}
              </div>
              {isOnline && <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full bg-green-500 border-2 border-white" />}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-medium truncate">{c.name}</span>
                {c.lastMessage && (
                  <span className="text-xs text-zinc-400 shrink-0">{formatTime(c.lastMessage.createdAt)}</span>
                )}
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm text-zinc-500 truncate">{preview(c, meId)}</span>
                {c.unreadCount > 0 && (
                  <span className="shrink-0 rounded-full bg-red-500 px-1.5 py-0.5 text-xs text-white min-w-5 text-center">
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
