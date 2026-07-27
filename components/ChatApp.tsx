"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { MessageSquarePlus, MessagesSquare, Users, Search, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { getSocket, useSocketEvent } from "@/lib/socket";
import { useDarkMode } from "@/lib/useDarkMode";
import { ensureNotifyPermission, notifyMessage, playNotifySound } from "@/lib/notify";
import type { ConversationDTO, MessageDTO, UserLite } from "@/lib/types";
import ConversationList from "@/components/ConversationList";
import ChatWindow from "@/components/ChatWindow";
import NewChatDialog from "@/components/NewChatDialog";
import FriendRequestsDialog from "@/components/FriendRequestsDialog";
import FriendList from "@/components/FriendList";
import PublicProfileClient from "@/components/PublicProfileClient";
import FavoritesDialog from "@/components/FavoritesDialog";
import GlobalSearchDialog from "@/components/GlobalSearchDialog";
import UserMenu from "@/components/UserMenu";
import ChangePasswordDialog from "@/components/ChangePasswordDialog";
import Avatar from "@/components/Avatar";
import IconButton from "@/components/ui/IconButton";
import { toast } from "@/components/Toast";
import { cn } from "@/lib/utils";
import { loadChatState, saveChatState } from "@/lib/uiCache";

type ConversationStatePayload = {
  conversationId: string;
  closedAt: string | null;
  foldedAt: string | null;
  pinnedAt: string | null;
};

export default function ChatApp({ me }: { me: UserLite }) {
  const router = useRouter();
  const restoredRef = useRef(false);
  const [meInfo, setMeInfo] = useState<UserLite>(me);
  const [conversations, setConversations] = useState<ConversationDTO[]>([]);
  const [convsLoaded, setConvsLoaded] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [online, setOnline] = useState<Set<string>>(new Set());
  const [showNewChat, setShowNewChat] = useState(false);
  const [showFriendRequests, setShowFriendRequests] = useState(false);
  const [showFavorites, setShowFavorites] = useState(false);
  const [showGlobalSearch, setShowGlobalSearch] = useState(false);
  const [searchSeed, setSearchSeed] = useState<{ convId: string; keyword: string; n: number } | null>(null);
  const [requestCount, setRequestCount] = useState(0);
  const [tab, setTab] = useState<"chats" | "friends">("chats");
  const [menuPos, setMenuPos] = useState<{ x: number; y: number } | null>(null);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [viewingFriend, setViewingFriend] = useState<UserLite | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const { dark, toggle } = useDarkMode();

  const refresh = useCallback(async () => {
    const res = await fetch("/api/conversations");
    setConvsLoaded(true);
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
      } else {
        const saved = loadChatState(me.id);
        if (saved) {
          setTab(saved.tab);
          if (saved.activeId) setActiveId(saved.activeId);
        }
      }
      restoredRef.current = true;
    }, 0);
    return () => clearTimeout(t);
  }, [refresh, refreshRequests, me.id]);

  useEffect(() => {
    if (!restoredRef.current) return;
    saveChatState(me.id, { activeId, tab });
  }, [activeId, tab, me.id]);

  useEffect(() => {
    const ask = () => {
      void ensureNotifyPermission();
      window.removeEventListener("pointerdown", ask);
    };
    window.addEventListener("pointerdown", ask);
    return () => window.removeEventListener("pointerdown", ask);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      try {
        setCollapsed(localStorage.getItem("sidebar-collapsed") === "1");
      } catch {}
    }, 0);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const total = conversations.reduce((sum, c) => sum + c.unreadCount, 0);
    document.title = total > 0 ? `(${total > 99 ? "99+" : total}) SnapChat` : "SnapChat";
  }, [conversations]);

  useSocketEvent("friend:request:new", () => {
    void refreshRequests();
  });

  useSocketEvent("friend:removed", ({ userId }: { userId: string }) => {
    setViewingFriend((prev) => (prev?.id === userId ? null : prev));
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
  const viewing = tab === "friends" ? viewingFriend : null;
  const totalUnread = conversations.reduce((sum, c) => sum + c.unreadCount, 0);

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
      toast.error(data.error ?? "更新会话状态失败");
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
      toast.error(data.error ?? "创建会话失败");
      return;
    }
    const { id } = await res.json();
    await refresh();
    setViewingFriend(null);
    setTab("chats");
    setActiveId(id);
  }

  function handleShowProfile(f: UserLite) {
    if (window.innerWidth < 768) {
      router.push(`/users/${f.id}`);
      return;
    }
    setViewingFriend(f);
  }

  function toggleCollapsed(v: boolean) {
    setCollapsed(v);
    try {
      localStorage.setItem("sidebar-collapsed", v ? "1" : "0");
    } catch {}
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
    <div className="flex h-dvh bg-zinc-100 dark:bg-zinc-950">
      <aside
        className={cn(
          "w-full flex-col border-r border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900 md:w-80 md:shrink-0",
          active || viewing ? "hidden md:flex" : "flex",
          collapsed && "md:hidden"
        )}
      >
        <header className="flex items-center justify-between px-4 py-3 border-b border-zinc-200 dark:border-zinc-800">
          <button
            title="账号菜单"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              setMenuPos({ x: r.left, y: r.bottom + 4 });
            }}
            className="flex min-w-0 items-center gap-2 rounded-lg px-1 py-0.5 transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <Avatar name={meInfo.name} avatarUrl={meInfo.avatarUrl} size="sm" />
            <span className="truncate font-medium text-zinc-900 dark:text-zinc-100">{meInfo.name}</span>
          </button>
          <div className="flex shrink-0 items-center gap-1">
            <IconButton
              icon={<PanelLeftClose />}
              title="收起侧栏"
              className="hidden md:block"
              onClick={() => toggleCollapsed(true)}
            />
            <IconButton icon={<Search />} title="全局搜索" onClick={() => setShowGlobalSearch(true)} />
            <IconButton icon={<MessageSquarePlus />} title="新聊天" onClick={() => setShowNewChat(true)} />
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
            {requestCount > 0 && (
              <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-xs text-white min-w-5 text-center leading-none">
                {requestCount > 99 ? "99+" : requestCount}
              </span>
            )}
          </button>
        </div>
        {tab === "chats" ? (
          <ConversationList
            conversations={conversations}
            loading={!convsLoaded}
            activeId={activeId}
            online={online}
            meId={me.id}
            onSelect={handleSelect}
            onClose={handleCloseConversation}
            onToggleFold={handleToggleFold}
            onTogglePin={handleTogglePin}
          />
        ) : (
          <FriendList
            online={online}
            onOpenChat={handleOpenChat}
            requestCount={requestCount}
            onOpenRequests={() => setShowFriendRequests(true)}
            onShowProfile={handleShowProfile}
            onFriendRemoved={(id) => setViewingFriend((prev) => (prev?.id === id ? null : prev))}
          />
        )}
      </aside>

      {collapsed && (
        <div className="hidden md:flex md:w-14 md:shrink-0 flex-col items-center gap-1 border-r border-zinc-200 bg-white py-3 dark:border-zinc-800 dark:bg-zinc-900">
          <IconButton icon={<PanelLeftOpen />} title="展开侧栏" onClick={() => toggleCollapsed(false)} />
          <div className="my-1 h-px w-8 bg-zinc-200 dark:bg-zinc-800" />
          <IconButton
            icon={<MessagesSquare />}
            title="聊天"
            active={tab === "chats"}
            badge={totalUnread}
            onClick={() => {
              setTab("chats");
              toggleCollapsed(false);
            }}
          />
          <IconButton
            icon={<Users />}
            title="好友"
            active={tab === "friends"}
            badge={requestCount}
            onClick={() => {
              setTab("friends");
              toggleCollapsed(false);
            }}
          />
          <div className="my-1 h-px w-8 bg-zinc-200 dark:bg-zinc-800" />
          <IconButton icon={<Search />} title="全局搜索" onClick={() => setShowGlobalSearch(true)} />
          <IconButton icon={<MessageSquarePlus />} title="新聊天" onClick={() => setShowNewChat(true)} />
        </div>
      )}

      <main className={cn("flex-1 min-w-0 flex-col", active || viewing ? "flex" : "hidden md:flex")}>
        {viewing ? (
          <div className="flex-1 min-h-0">
            <PublicProfileClient
              key={viewing.id}
              userId={viewing.id}
              embedded
              onOpenChat={(userId) => void handleOpenChat(userId)}
              onClose={() => setViewingFriend(null)}
            />
          </div>
        ) : active ? (
          <ChatWindow
            key={active.id + (searchSeed?.convId === active.id ? `-${searchSeed.n}` : "")}
            conversation={active}
            me={me}
            online={online}
            conversations={conversations}
            initialSearch={searchSeed?.convId === active.id ? searchSeed.keyword : undefined}
            onReadSent={() => {}}
            onChanged={refresh}
            onBack={() => setActiveId(null)}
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
      {menuPos && (
        <UserMenu
          x={menuPos.x}
          y={menuPos.y}
          dark={dark}
          onToggleDark={toggle}
          onOpenFavorites={() => setShowFavorites(true)}
          onOpenChangePassword={() => setShowChangePassword(true)}
          onClose={() => setMenuPos(null)}
        />
      )}
      {showChangePassword && <ChangePasswordDialog onClose={() => setShowChangePassword(false)} />}
    </div>
  );
}
