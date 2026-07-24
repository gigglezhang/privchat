"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { signOut } from "next-auth/react";
import { MessageSquarePlus, UserPlus, LogOut, Moon, Sun, MessagesSquare, Users, Search, Star } from "lucide-react";
import { getSocket, useSocketEvent } from "@/lib/socket";
import { useDarkMode } from "@/lib/useDarkMode";
import { ensureNotifyPermission, notifyMessage, playNotifySound } from "@/lib/notify";
import type { ConversationDTO, MessageDTO, UserLite } from "@/lib/types";
import ConversationList from "@/components/ConversationList";
import ChatWindow from "@/components/ChatWindow";
import NewChatDialog from "@/components/NewChatDialog";
import FriendRequestsDialog from "@/components/FriendRequestsDialog";
import FriendList from "@/components/FriendList";
import FavoritesDialog from "@/components/FavoritesDialog";
import GlobalSearchDialog from "@/components/GlobalSearchDialog";
import Avatar from "@/components/Avatar";
import { cn } from "@/lib/utils";

type ConversationStatePayload = {
  conversationId: string;
  closedAt: string | null;
  foldedAt: string | null;
  pinnedAt: string | null;
};

export default function ChatApp({ me }: { me: UserLite }) {
  const [meInfo, setMeInfo] = useState<UserLite>(me);
  const [conversations, setConversations] = useState<ConversationDTO[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [online, setOnline] = useState<Set<string>>(new Set());
  const [showNewChat, setShowNewChat] = useState(false);
  const [showFriendRequests, setShowFriendRequests] = useState(false);
  const [showFavorites, setShowFavorites] = useState(false);
  const [showGlobalSearch, setShowGlobalSearch] = useState(false);
  const [searchSeed, setSearchSeed] = useState<{ convId: string; keyword: string; n: number } | null>(null);
  const [requestCount, setRequestCount] = useState(0);
  const [tab, setTab] = useState<"chats" | "friends">("chats");
  const { dark, toggle } = useDarkMode();

  const refresh = useCallback(async () => {
    const res = await fetch("/api/conversations");
    if (res.ok) {
      const data = await res.json();
      setConversations(data.conversations);
      const socket = getSocket();
      for (const c of data.conversations as ConversationDTO[]) {
        socket.emit("conv:join", { conversationId: c.id });
      }
    }
  }, []);

  const refreshRequests = useCallback(async () => {
    const res = await fetch("/api/friends/requests");
    if (res.ok) {
      const data = await res.json();
      setRequestCount(data.received.length);
    }
  }, []);

  useEffect(() => {
    getSocket();
    const t = setTimeout(() => {
      void refresh();
      void refreshRequests();
      fetch("/api/me")
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { user?: UserLite } | null) => {
          if (d?.user) setMeInfo({ id: d.user.id, name: d.user.name, username: d.user.username, avatarUrl: d.user.avatarUrl });
        })
        .catch(() => {});
      const c = new URLSearchParams(window.location.search).get("c");
      if (c) {
        setActiveId(c);
        window.history.replaceState(null, "", "/");
      }
    }, 0);
    return () => clearTimeout(t);
  }, [refresh, refreshRequests]);

  useEffect(() => {
    const ask = () => {
      void ensureNotifyPermission();
      window.removeEventListener("pointerdown", ask);
    };
    window.addEventListener("pointerdown", ask);
    return () => window.removeEventListener("pointerdown", ask);
  }, []);

  useEffect(() => {
    const total = conversations.reduce((sum, c) => sum + c.unreadCount, 0);
    document.title = total > 0 ? `(${total > 99 ? "99+" : total}) SnapChat` : "SnapChat";
  }, [conversations]);

  useSocketEvent("friend:request:new", () => {
    void refreshRequests();
  });

  useSocketEvent("conv:added", () => {
    void refresh();
  });

  useSocketEvent("conv:updated", () => {
    void refresh();
  });

  useSocketEvent("conv:removed", ({ conversationId }: { conversationId: string }) => {
    setActiveId((prev) => (prev === conversationId ? null : prev));
    void refresh();
  });

  useSocketEvent("conv:state", ({ conversationId, closedAt }: ConversationStatePayload) => {
    if (closedAt) setActiveId((prev) => (prev === conversationId ? null : prev));
    void refresh();
  });

  useSocketEvent("group:invite:new", () => {
    void refresh();
  });

  useSocketEvent("group:invite:resolved", () => {
    void refresh();
  });

  useSocketEvent("presence:list", (ids: string[]) => setOnline(new Set(ids)));
  useSocketEvent("presence:update", ({ userId, online: on }: { userId: string; online: boolean }) => {
    setOnline((prev) => {
      const next = new Set(prev);
      if (on) next.add(userId);
      else next.delete(userId);
      return next;
    });
  });

  useSocketEvent("message:new", (msg: MessageDTO) => {
    if (msg.senderId !== me.id && msg.type !== "system") {
      const conv = conversations.find((c) => c.id === msg.conversationId);
      const mentioned = msg.mentionIds.includes(me.id);
      const inactive = msg.conversationId !== activeId || document.hidden;
      if (conv && inactive && (!conv.foldedAt || mentioned)) {
        playNotifySound();
        notifyMessage(msg, conv);
      }
    }
    setConversations((prev) => {
      const idx = prev.findIndex((c) => c.id === msg.conversationId);
      if (idx === -1) {
        refresh();
        return prev;
      }
      const conv = prev[idx];
      const isActive = msg.conversationId === activeId;
      const alreadyRead = isActive || msg.senderId === me.id;
      const updated: ConversationDTO = {
        ...conv,
        lastMessage: msg as ConversationDTO["lastMessage"],
        unreadCount: alreadyRead ? 0 : conv.unreadCount + 1,
        hasMention: alreadyRead ? false : conv.hasMention || msg.mentionIds.includes(me.id),
        updatedAt: msg.createdAt,
      };
      if (conv.foldedAt) {
        return prev.map((c) => (c.id === conv.id ? updated : c));
      }
      const next = [...prev];
      next.splice(idx, 1);
      if (conv.pinnedAt) {
        return [updated, ...next];
      }
      const firstUnpinnedIdx = next.findIndex((c) => !c.pinnedAt);
      if (firstUnpinnedIdx === -1) return [...next, updated];
      next.splice(firstUnpinnedIdx, 0, updated);
      return next;
    });
  });

  useSocketEvent("message:recalled", ({ messageId, conversationId }: { messageId: string; conversationId: string }) => {
    setConversations((prev) =>
      prev.map((c) =>
        c.id === conversationId && c.lastMessage?.id === messageId
          ? { ...c, lastMessage: { ...c.lastMessage, recalledAt: new Date().toISOString() } as ConversationDTO["lastMessage"] }
          : c
      )
    );
  });

  const active = conversations.find((c) => c.id === activeId) ?? null;

  function handleSelect(id: string) {
    setActiveId(id);
    setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, unreadCount: 0, hasMention: false } : c)));
  }

  async function updateConversationState(id: string, state: { closed?: boolean; folded?: boolean; pinned?: boolean }) {
    const res = await fetch(`/api/conversations/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(state),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      alert(data.error ?? "更新会话状态失败");
      return;
    }
    if (state.closed) setActiveId((prev) => (prev === id ? null : prev));
    await refresh();
  }

  function handleCloseConversation(id: string) {
    void updateConversationState(id, { closed: true });
  }

  function handleToggleFold(id: string, folded: boolean) {
    void updateConversationState(id, { folded });
  }

  function handleTogglePin(id: string, pinned: boolean) {
    void updateConversationState(id, { pinned });
  }

  async function handleCreated(id: string) {
    setShowNewChat(false);
    await refresh();
    setActiveId(id);
  }

  async function handleOpenChat(userId: string) {
    const res = await fetch("/api/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "dm", userId }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      alert(data.error ?? "创建会话失败");
      return;
    }
    const { id } = await res.json();
    await refresh();
    setTab("chats");
    setActiveId(id);
  }

  function handleSearchOpenConversation(conversationId: string, keyword?: string) {
    setShowGlobalSearch(false);
    setTab("chats");
    if (keyword) setSearchSeed({ convId: conversationId, keyword, n: Date.now() });
    setActiveId(conversationId);
  }

  function handleSearchOpenFriend(userId: string) {
    setShowGlobalSearch(false);
    void handleOpenChat(userId);
  }

  return (
    <div className="flex h-screen bg-zinc-100 dark:bg-zinc-950">
      <aside className="w-80 shrink-0 flex flex-col border-r border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <header className="flex items-center justify-between px-4 py-3 border-b border-zinc-200 dark:border-zinc-800">
          <Link
            href="/profile"
            title="个人资料"
            className="flex items-center gap-2 rounded-lg px-1 py-0.5 transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <Avatar name={meInfo.name} avatarUrl={meInfo.avatarUrl} size="sm" />
            <span className="font-medium text-zinc-900 dark:text-zinc-100">{meInfo.name}</span>
          </Link>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setShowGlobalSearch(true)}
              title="全局搜索"
              className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-700 transition-colors dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
            >
              <Search className="h-4.5 w-4.5" />
            </button>
            <button
              onClick={() => setShowFavorites(true)}
              title="我的收藏"
              className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-700 transition-colors dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
            >
              <Star className="h-4.5 w-4.5" />
            </button>
            <button
              onClick={() => setShowFriendRequests(true)}
              title="好友请求"
              className="relative rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-700 transition-colors dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
            >
              <UserPlus className="h-4.5 w-4.5" />
              {requestCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-medium text-white">
                  {requestCount}
                </span>
              )}
            </button>
            <button
              onClick={() => setShowNewChat(true)}
              title="新聊天"
              className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-700 transition-colors dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
            >
              <MessageSquarePlus className="h-4.5 w-4.5" />
            </button>
            <button
              onClick={toggle}
              title={dark ? "切换到浅色模式" : "切换到深色模式"}
              className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-700 transition-colors dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
            >
              {dark ? <Sun className="h-4.5 w-4.5" /> : <Moon className="h-4.5 w-4.5" />}
            </button>
            <button
              onClick={() => signOut({ callbackUrl: "/login" })}
              title="退出登录"
              className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 hover:text-red-500 transition-colors dark:text-zinc-400 dark:hover:bg-zinc-800"
            >
              <LogOut className="h-4.5 w-4.5" />
            </button>
          </div>
        </header>
        <div className="flex border-b border-zinc-200 dark:border-zinc-800">
          <button
            onClick={() => setTab("chats")}
            className={cn(
              "flex flex-1 items-center justify-center gap-1.5 py-2 text-sm transition-colors",
              tab === "chats"
                ? "border-b-2 border-blue-600 font-medium text-blue-600 dark:text-blue-400"
                : "text-zinc-500 hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-200"
            )}
          >
            <MessagesSquare className="h-4 w-4" />
            聊天
          </button>
          <button
            onClick={() => setTab("friends")}
            className={cn(
              "flex flex-1 items-center justify-center gap-1.5 py-2 text-sm transition-colors",
              tab === "friends"
                ? "border-b-2 border-blue-600 font-medium text-blue-600 dark:text-blue-400"
                : "text-zinc-500 hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-200"
            )}
          >
            <Users className="h-4 w-4" />
            好友
          </button>
        </div>
        {tab === "chats" ? (
          <ConversationList
            conversations={conversations}
            activeId={activeId}
            online={online}
            meId={me.id}
            onSelect={handleSelect}
            onClose={handleCloseConversation}
            onToggleFold={handleToggleFold}
            onTogglePin={handleTogglePin}
          />
        ) : (
          <FriendList online={online} onOpenChat={handleOpenChat} />
        )}
      </aside>

      <main className="flex-1 flex flex-col min-w-0">
        {active ? (
          <ChatWindow
            key={active.id + (searchSeed?.convId === active.id ? `-${searchSeed.n}` : "")}
            conversation={active}
            me={me}
            online={online}
            conversations={conversations}
            initialSearch={searchSeed?.convId === active.id ? searchSeed.keyword : undefined}
            onReadSent={() => {}}
            onChanged={refresh}
          />
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 text-zinc-400 dark:text-zinc-500">
            <div className="rounded-3xl bg-zinc-200/60 p-6 dark:bg-zinc-800/60">
              <MessagesSquare className="h-12 w-12" />
            </div>
            <p className="text-sm">选择或创建一个会话开始聊天</p>
          </div>
        )}
      </main>

      {showNewChat && <NewChatDialog onClose={() => setShowNewChat(false)} onCreated={handleCreated} />}
      {showFriendRequests && (
        <FriendRequestsDialog onClose={() => setShowFriendRequests(false)} onChanged={refreshRequests} />
      )}
      {showFavorites && (
        <FavoritesDialog
          onClose={() => setShowFavorites(false)}
          onOpenConversation={(id) => {
            setShowFavorites(false);
            setTab("chats");
            setActiveId(id);
          }}
        />
      )}
      {showGlobalSearch && (
        <GlobalSearchDialog
          onClose={() => setShowGlobalSearch(false)}
          onOpenConversation={handleSearchOpenConversation}
          onOpenFriend={handleSearchOpenFriend}
        />
      )}
    </div>
  );
}
