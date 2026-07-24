"use client";

import { useEffect, useState } from "react";
import { MessageSquareText, Search, Users, X } from "lucide-react";
import type { UserLite } from "@/lib/types";
import Avatar from "@/components/Avatar";

type SearchConversation = {
  id: string;
  type: string;
  name: string | null;
  avatarUrl: string | null;
};

type SearchMessage = {
  id: string;
  conversationId: string;
  conversationName: string;
  content: string;
  createdAt: string;
  sender: { id: string; name: string; avatarUrl: string | null };
};

export default function GlobalSearchDialog({
  onClose,
  onOpenConversation,
  onOpenFriend,
}: {
  onClose: () => void;
  onOpenConversation: (conversationId: string, keyword?: string) => void;
  onOpenFriend: (userId: string) => void;
}) {
  const [q, setQ] = useState("");
  const [friends, setFriends] = useState<UserLite[]>([]);
  const [conversations, setConversations] = useState<SearchConversation[]>([]);
  const [messages, setMessages] = useState<SearchMessage[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const t = setTimeout(async () => {
      if (!q.trim()) {
        setFriends([]);
        setConversations([]);
        setMessages([]);
        return;
      }
      setSearching(true);
      const res = await fetch(`/api/search?q=${encodeURIComponent(q.trim())}`);
      setSearching(false);
      if (!res.ok) return;
      const data = await res.json();
      setFriends(data.friends);
      setConversations(data.conversations);
      setMessages(data.messages);
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  const hasResult = friends.length > 0 || conversations.length > 0 || messages.length > 0;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 pt-24 backdrop-blur-sm animate-fade-in" onClick={onClose}>
      <div
        className="w-full max-w-lg rounded-2xl bg-white p-4 shadow-2xl animate-zoom-in dark:bg-zinc-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 rounded-lg border border-zinc-300 px-3 py-2 focus-within:ring-2 focus-within:ring-blue-500 dark:border-zinc-700">
          <Search className="h-4 w-4 shrink-0 text-zinc-400" />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && onClose()}
            placeholder="搜索好友、会话、消息…"
            className="flex-1 bg-transparent text-sm text-zinc-900 outline-none placeholder:text-zinc-400 dark:text-zinc-100 dark:placeholder:text-zinc-500"
          />
          <button onClick={onClose} className="text-zinc-400 transition-colors hover:text-zinc-600 dark:hover:text-zinc-300">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-2 max-h-96 overflow-y-auto">
          {friends.length > 0 && (
            <>
              <p className="px-2 pb-1 pt-2 text-xs font-medium text-zinc-400 dark:text-zinc-500">
                <Users className="mr-1 inline h-3 w-3" />
                好友
              </p>
              {friends.map((u) => (
                <button
                  key={u.id}
                  onClick={() => onOpenFriend(u.id)}
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800"
                >
                  <Avatar name={u.name} avatarUrl={u.avatarUrl} size="sm" />
                  <span className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    {u.remark || u.name}
                  </span>
                </button>
              ))}
            </>
          )}

          {conversations.length > 0 && (
            <>
              <p className="px-2 pb-1 pt-2 text-xs font-medium text-zinc-400 dark:text-zinc-500">
                <MessageSquareText className="mr-1 inline h-3 w-3" />
                会话
              </p>
              {conversations.map((c) => (
                <button
                  key={c.id}
                  onClick={() => onOpenConversation(c.id)}
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800"
                >
                  <Avatar name={c.name ?? "会话"} avatarUrl={c.avatarUrl} size="sm" />
                  <span className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">{c.name}</span>
                  <span className="text-xs text-zinc-400 dark:text-zinc-500">{c.type === "group" ? "群聊" : "单聊"}</span>
                </button>
              ))}
            </>
          )}

          {messages.length > 0 && (
            <>
              <p className="px-2 pb-1 pt-2 text-xs font-medium text-zinc-400 dark:text-zinc-500">消息</p>
              {messages.map((m) => (
                <button
                  key={m.id}
                  onClick={() => onOpenConversation(m.conversationId, q.trim())}
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800"
                >
                  <Avatar name={m.sender.name} avatarUrl={m.sender.avatarUrl} size="sm" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline gap-2">
                      <span className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">{m.conversationName}</span>
                      <span className="shrink-0 text-xs text-zinc-400 dark:text-zinc-500">
                        {new Date(m.createdAt).toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" })}
                      </span>
                    </div>
                    <div className="truncate text-sm text-zinc-500 dark:text-zinc-400">
                      {m.sender.name}: {m.content}
                    </div>
                  </div>
                </button>
              ))}
            </>
          )}

          {q.trim() && !searching && !hasResult && (
            <p className="py-8 text-center text-sm text-zinc-400 dark:text-zinc-500">没有找到相关内容</p>
          )}
          {!q.trim() && (
            <p className="py-8 text-center text-sm text-zinc-400 dark:text-zinc-500">输入关键词开始搜索</p>
          )}
        </div>
      </div>
    </div>
  );
}
