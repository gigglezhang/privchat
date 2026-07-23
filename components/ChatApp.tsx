"use client";

import { useCallback, useEffect, useState } from "react";
import { signOut } from "next-auth/react";
import { getSocket, useSocketEvent } from "@/lib/socket";
import type { ConversationDTO, MessageDTO, UserLite } from "@/lib/types";
import ConversationList from "@/components/ConversationList";
import ChatWindow from "@/components/ChatWindow";
import NewChatDialog from "@/components/NewChatDialog";

export default function ChatApp({ me }: { me: UserLite }) {
  const [conversations, setConversations] = useState<ConversationDTO[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [online, setOnline] = useState<Set<string>>(new Set());
  const [showNewChat, setShowNewChat] = useState(false);

  const refresh = useCallback(async () => {
    const res = await fetch("/api/conversations");
    if (res.ok) {
      const data = await res.json();
      setConversations(data.conversations);
    }
  }, []);

  useEffect(() => {
    getSocket();
    const t = setTimeout(() => void refresh(), 0);
    return () => clearTimeout(t);
  }, [refresh]);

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
    setConversations((prev) => {
      const idx = prev.findIndex((c) => c.id === msg.conversationId);
      if (idx === -1) {
        refresh();
        return prev;
      }
      const conv = prev[idx];
      const isActive = msg.conversationId === activeId;
      const updated: ConversationDTO = {
        ...conv,
        lastMessage: msg as ConversationDTO["lastMessage"],
        unreadCount: isActive || msg.senderId === me.id ? 0 : conv.unreadCount + 1,
        updatedAt: msg.createdAt,
      };
      const next = [...prev];
      next.splice(idx, 1);
      return [updated, ...next];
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
    setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, unreadCount: 0 } : c)));
  }

  async function handleCreated(id: string) {
    setShowNewChat(false);
    await refresh();
    setActiveId(id);
  }

  return (
    <div className="flex h-screen bg-zinc-100">
      <aside className="w-80 shrink-0 flex flex-col border-r bg-white">
        <header className="flex items-center justify-between px-4 py-3 border-b">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-full bg-blue-500 text-white flex items-center justify-center text-sm font-medium">
              {me.name.slice(0, 1)}
            </div>
            <span className="font-medium">{me.name}</span>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => setShowNewChat(true)}
              className="rounded-lg bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-700"
            >
              + 新聊天
            </button>
            <button onClick={() => signOut({ callbackUrl: "/login" })} className="text-sm text-zinc-400 hover:text-zinc-600">
              退出
            </button>
          </div>
        </header>
        <ConversationList
          conversations={conversations}
          activeId={activeId}
          online={online}
          meId={me.id}
          onSelect={handleSelect}
        />
      </aside>

      <main className="flex-1 flex flex-col min-w-0">
        {active ? (
          <ChatWindow key={active.id} conversation={active} me={me} online={online} onReadSent={() => {}} />
        ) : (
          <div className="flex-1 flex items-center justify-center text-zinc-400">选择或创建一个会话开始聊天</div>
        )}
      </main>

      {showNewChat && <NewChatDialog onClose={() => setShowNewChat(false)} onCreated={handleCreated} />}
    </div>
  );
}
