"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, Pin } from "lucide-react";
import type { ConversationDTO } from "@/lib/types";
import { GAME_TYPE_NAMES, type GameCardContent } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useLongPress } from "@/lib/useLongPress";
import Avatar from "@/components/Avatar";
import HoverProfileCard from "@/components/UserHoverCard";
import ConversationContextMenu from "@/components/ConversationContextMenu";
import { Skeleton } from "@/components/Skeleton";
import { renderEmojis } from "@/lib/emoji";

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
  if (m.type === "video") return `${prefix}[视频]`;
  if (m.type === "merged") return `${prefix}[聊天记录]`;
  if (m.type === "game") {
    let name = "游戏";
    try {
      const card = JSON.parse(m.content) as GameCardContent;
      name = GAME_TYPE_NAMES[card.gameType] ?? name;
    } catch {}
    return `${prefix}[${name}]`;
  }
  return (
    <>
      {prefix}
      {renderEmojis(m.content)}
    </>
  );
}

function UnreadBadge({ conversation }: { conversation: ConversationDTO }) {
  if (conversation.unreadCount === 0) return null;
  const strong = !conversation.foldedAt || conversation.hasMention;
  return (
    <span
      className={cn(
        "shrink-0 rounded-full px-1.5 py-0.5 text-xs min-w-5 text-center leading-none",
        strong ? "bg-red-500 text-white" : "bg-zinc-300 text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300"
      )}
    >
      {conversation.unreadCount > 99 ? "99+" : conversation.unreadCount}
    </span>
  );
}

function ConversationItem({
  conversation,
  active,
  online,
  meId,
  onSelect,
  onOpenMenu,
}: {
  conversation: ConversationDTO;
  active: boolean;
  online: Set<string>;
  meId: string;
  onSelect: (id: string) => void;
  onOpenMenu: (conversation: ConversationDTO, x: number, y: number) => void;
}) {
  const isOnline = conversation.type === "dm" && conversation.peer ? online.has(conversation.peer.id) : false;
  const folded = Boolean(conversation.foldedAt);

  const longPress = useLongPress((e) => {
    const t = e.touches[0];
    if (t) onOpenMenu(conversation, t.clientX, t.clientY);
  });

  return (
    <div
      onContextMenu={(e) => {
        e.preventDefault();
        onOpenMenu(conversation, e.clientX, e.clientY);
      }}
      {...longPress}
      className={cn(
        "group relative flex w-full items-center transition-colors",
        "hover:bg-zinc-50 dark:hover:bg-zinc-800/60",
        active && "bg-blue-50 hover:bg-blue-50 dark:bg-blue-950/40 dark:hover:bg-blue-950/40"
      )}
    >
      {active && <span className="absolute left-0 top-2 bottom-2 w-0.5 rounded-full bg-blue-600" />}
      <button
        onClick={() => onSelect(conversation.id)}
        className={cn("flex min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left", folded && "opacity-75")}
      >
        <div className="relative shrink-0">
          {conversation.type === "dm" && conversation.peer ? (
            <HoverProfileCard
              userId={conversation.peer.id}
              online={isOnline}
              fallback={{ name: conversation.peer.name, avatarUrl: conversation.peer.avatarUrl }}
            >
              <span className="block">
                <Avatar name={conversation.peer.name} avatarUrl={conversation.peer.avatarUrl} size="md" />
              </span>
            </HoverProfileCard>
          ) : (
            <Avatar name="群" avatarUrl={conversation.avatarUrl} size="md" />
          )}
          {isOnline && (
            <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full bg-green-500 border-2 border-white dark:border-zinc-900" />
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-medium truncate text-zinc-900 dark:text-zinc-100">{conversation.name}</span>
            {conversation.pinnedAt && <Pin className="h-3.5 w-3.5 shrink-0 self-center text-zinc-400 dark:text-zinc-500" />}
            {conversation.lastMessage && (
              <span className="text-xs text-zinc-400 dark:text-zinc-500 shrink-0">{formatTime(conversation.lastMessage.createdAt)}</span>
            )}
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="flex-1 truncate text-sm text-zinc-500 dark:text-zinc-400">
              {conversation.hasMention && conversation.unreadCount > 0 && <span className="text-red-500">[有人@我] </span>}
              {preview(conversation, meId)}
            </span>
            <UnreadBadge conversation={conversation} />
          </div>
        </div>
      </button>
    </div>
  );
}

export default function ConversationList({
  conversations,
  loading,
  activeId,
  online,
  meId,
  onSelect,
  onClose,
  onToggleFold,
  onTogglePin,
}: {
  conversations: ConversationDTO[];
  loading: boolean;
  activeId: string | null;
  online: Set<string>;
  meId: string;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onToggleFold: (id: string, folded: boolean) => void;
  onTogglePin: (id: string, pinned: boolean) => void;
}) {
  const [foldedOpen, setFoldedOpen] = useState(false);
  const [menu, setMenu] = useState<{ conversation: ConversationDTO; x: number; y: number } | null>(null);
  const normalConversations = conversations.filter((c) => !c.foldedAt);
  const foldedConversations = conversations.filter((c) => c.foldedAt);
  const foldedUnread = foldedConversations.reduce((sum, c) => sum + c.unreadCount, 0);
  const foldedMention = foldedConversations.some((c) => c.hasMention && c.unreadCount > 0);

  function openMenu(conversation: ConversationDTO, x: number, y: number) {
    setMenu({ conversation, x, y });
  }

  return (
    <div className="flex-1 overflow-y-auto py-1">
      {loading &&
        Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="flex items-center gap-3 px-4 py-3">
            <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3.5 w-2/5" />
              <Skeleton className="h-3 w-3/5" />
            </div>
          </div>
        ))}
      {!loading && conversations.length === 0 && (
        <p className="p-4 text-sm text-zinc-400 dark:text-zinc-500 text-center">还没有会话，点击右上角图标发起新聊天</p>
      )}
      {normalConversations.map((conversation) => (
        <ConversationItem
          key={conversation.id}
          conversation={conversation}
          active={activeId === conversation.id}
          online={online}
          meId={meId}
          onSelect={onSelect}
          onOpenMenu={openMenu}
        />
      ))}
      {foldedConversations.length > 0 && (
        <>
          <button
            onClick={() => setFoldedOpen((open) => !open)}
            className="flex w-full items-center gap-2 border-t border-zinc-200 px-4 py-2.5 text-xs text-zinc-500 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800/60"
          >
            {foldedOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            <span className="font-medium">折叠的聊天</span>
            <span className="text-zinc-400 dark:text-zinc-500">{foldedConversations.length}</span>
            {foldedUnread > 0 && (
              <span
                className={cn(
                  "ml-auto rounded-full px-1.5 py-0.5 min-w-5 text-center leading-none",
                  foldedMention ? "bg-red-500 text-white" : "bg-zinc-300 text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300"
                )}
              >
                {foldedUnread > 99 ? "99+" : foldedUnread}
              </span>
            )}
          </button>
          {foldedOpen &&
            foldedConversations.map((conversation) => (
              <ConversationItem
                key={conversation.id}
                conversation={conversation}
                active={activeId === conversation.id}
                online={online}
                meId={meId}
                onSelect={onSelect}
                onOpenMenu={openMenu}
              />
            ))}
        </>
      )}
      {menu && (
        <ConversationContextMenu
          conversation={menu.conversation}
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          onTogglePin={onTogglePin}
          onToggleFold={onToggleFold}
          onCloseConversation={onClose}
        />
      )}
    </div>
  );
}
