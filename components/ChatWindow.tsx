"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Search, Users, Loader2, Forward, X } from "lucide-react";
import { getSocket, useSocketEvent } from "@/lib/socket";
import type { AttachmentDTO, ConversationDTO, MessageDTO, UserLite } from "@/lib/types";
import MessageBubble from "@/components/MessageBubble";
import MessageInput from "@/components/MessageInput";
import GroupPanel from "@/components/GroupPanel";
import ForwardDialog from "@/components/ForwardDialog";
import ReadReceiptDialog, { type ReaderEntry } from "@/components/ReadReceiptDialog";

type MemberState = { userId: string; lastReadAt: string };

function dayLabel(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return "今天";
  if (d.toDateString() === yesterday.toDateString()) return "昨天";
  if (d.getFullYear() === now.getFullYear()) {
    return d.toLocaleDateString("zh-CN", { month: "long", day: "numeric" });
  }
  return d.toLocaleDateString("zh-CN", { year: "numeric", month: "long", day: "numeric" });
}

export default function ChatWindow({
  conversation,
  me,
  online,
  conversations,
  initialSearch,
  onChanged,
}: {
  conversation: ConversationDTO;
  me: UserLite;
  online: Set<string>;
  conversations: ConversationDTO[];
  initialSearch?: string;
  onReadSent: () => void;
  onChanged: () => void;
}) {
  const [messages, setMessages] = useState<MessageDTO[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [typingUsers, setTypingUsers] = useState<Set<string>>(new Set());
  const [members, setMembers] = useState<MemberState[]>(
    conversation.members.map((m) => ({ userId: m.userId, lastReadAt: m.lastReadAt }))
  );
  const [replyTo, setReplyTo] = useState<MessageDTO | null>(null);
  const [searchQ, setSearchQ] = useState(initialSearch ?? "");
  const [searchOpen, setSearchOpen] = useState(!!initialSearch);
  const [showPanel, setShowPanel] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string> | null>(null);
  const [showForward, setShowForward] = useState(false);
  const [readReceiptFor, setReadReceiptFor] = useState<MessageDTO | null>(null);
  const [favIds, setFavIds] = useState<Set<string>>(new Set());

  const scrollRef = useRef<HTMLDivElement>(null);
  const stickBottom = useRef(true);
  const typingTimers = useRef<Map<string, NodeJS.Timeout>>(new Map());

  const convId = conversation.id;

  const scrollToBottom = useCallback((smooth = false) => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  }, []);

  const emitRead = useCallback(() => {
    getSocket().emit("read", { conversationId: convId });
    setMembers((prev) => prev.map((m) => (m.userId === me.id ? { ...m, lastReadAt: new Date().toISOString() } : m)));
  }, [convId, me.id]);

  const loadMessages = useCallback(
    async (cursor?: string, q?: string) => {
      const params = new URLSearchParams();
      if (cursor) params.set("cursor", cursor);
      if (q) params.set("q", q);
      const res = await fetch(`/api/conversations/${convId}/messages?${params}`);
      if (!res.ok) return null;
      return (await res.json()) as { messages: MessageDTO[]; nextCursor: string | null };
    },
    [convId]
  );

  useEffect(() => {
    (async () => {
      const data = await loadMessages(undefined, searchQ || undefined);
      if (data) {
        setMessages(data.messages);
        setNextCursor(data.nextCursor);
        setTimeout(() => scrollToBottom(), 0);
      }
      emitRead();
    })();
  }, [loadMessages, emitRead, scrollToBottom, searchQ]);

  useSocketEvent("message:new", (msg: MessageDTO) => {
    if (msg.conversationId !== convId) return;
    setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    if (stickBottom.current) setTimeout(() => scrollToBottom(true), 0);
    if (msg.senderId !== me.id) emitRead();
  });

  useSocketEvent("message:recalled", ({ messageId, conversationId }: { messageId: string; conversationId: string }) => {
    if (conversationId !== convId) return;
    setMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, recalledAt: new Date().toISOString() } : m))
    );
  });

  useSocketEvent("message:edited", ({ messageId, conversationId, content, editedAt }: { messageId: string; conversationId: string; content: string; editedAt: string }) => {
    if (conversationId !== convId) return;
    setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, content, editedAt } : m)));
  });

  useSocketEvent("message:reaction", ({ messageId, conversationId, reactions }: { messageId: string; conversationId: string; reactions: MessageDTO["reactions"] }) => {
    if (conversationId !== convId) return;
    setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, reactions } : m)));
  });

  useEffect(() => {
    fetch("/api/favorites?ids=1")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { messageIds?: string[] } | null) => {
        if (d?.messageIds) setFavIds(new Set(d.messageIds));
      })
      .catch(() => {});
  }, []);

  useSocketEvent("typing", ({ conversationId, userId, isTyping }: { conversationId: string; userId: string; isTyping: boolean }) => {
    if (conversationId !== convId || userId === me.id) return;
    setTypingUsers((prev) => {
      const next = new Set(prev);
      if (isTyping) next.add(userId);
      else next.delete(userId);
      return next;
    });
    const timers = typingTimers.current;
    if (isTyping) {
      clearTimeout(timers.get(userId));
      timers.set(
        userId,
        setTimeout(() => setTypingUsers((prev) => {
          const next = new Set(prev);
          next.delete(userId);
          return next;
        }), 3000)
      );
    }
  });

  useSocketEvent("read:update", ({ conversationId, userId, lastReadAt }: { conversationId: string; userId: string; lastReadAt: string }) => {
    if (conversationId !== convId) return;
    setMembers((prev) => prev.map((m) => (m.userId === userId ? { ...m, lastReadAt } : m)));
  });

  async function loadOlder() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    const el = scrollRef.current;
    const prevHeight = el?.scrollHeight ?? 0;
    const data = await loadMessages(nextCursor, searchQ || undefined);
    if (data) {
      setMessages((prev) => [...data.messages, ...prev]);
      setNextCursor(data.nextCursor);
      requestAnimationFrame(() => {
        if (el) el.scrollTop = el.scrollHeight - prevHeight;
      });
    }
    setLoadingMore(false);
  }

  function onScroll() {
    const el = scrollRef.current;
    if (!el) return;
    stickBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (el.scrollTop < 60) loadOlder();
  }

  async function send(payload: { type: string; content: string; attachments?: AttachmentDTO[]; mentionIds?: string[] }) {
    const { type, content, attachments = [], mentionIds = [] } = payload;
    const socket = getSocket();
    const tempId = `temp-${Date.now()}`;
    const optimistic: MessageDTO = {
      id: tempId,
      conversationId: convId,
      senderId: me.id,
      type: type as MessageDTO["type"],
      content,
      replyToId: replyTo?.id ?? null,
      mentionIds,
      replyTo: replyTo
        ? { id: replyTo.id, content: replyTo.content, type: replyTo.type, recalledAt: replyTo.recalledAt, sender: { name: replyTo.sender.name } }
        : null,
      recalledAt: null,
      editedAt: null,
      reactions: [],
      createdAt: new Date().toISOString(),
      sender: { id: me.id, name: me.name, avatarUrl: me.avatarUrl },
      attachments,
      pending: true,
    };
    setMessages((prev) => [...prev, optimistic]);
    setReplyTo(null);
    setTimeout(() => scrollToBottom(true), 0);
    socket.emit(
      "message:send",
      { conversationId: convId, type, content, replyToId: replyTo?.id, attachments, mentionIds },
      (res: { message?: MessageDTO; error?: string }) => {
        if (res?.message) {
          const real = res.message;
          setMessages((prev) =>
            prev
              .filter((m) => m.id !== real.id)
              .map((m) => (m.id === tempId ? { ...real, replyTo: optimistic.replyTo } : m))
          );
        } else {
          setMessages((prev) => prev.filter((m) => m.id !== tempId));
          alert(res?.error ?? "发送失败");
        }
      }
    );
  }

  function recall(messageId: string) {
    getSocket().emit("message:recall", { messageId }, (res: { error?: string }) => {
      if (res?.error) alert(res.error);
    });
  }

  function saveEdit(messageId: string, content: string) {
    getSocket().emit("message:edit", { messageId, content }, (res: { error?: string }) => {
      if (res?.error) alert(res.error);
    });
    setEditingId(null);
  }

  function react(messageId: string, emoji: string) {
    getSocket().emit("message:react", { messageId, emoji }, (res: { error?: string }) => {
      if (res?.error) alert(res.error);
    });
  }

  async function toggleFavorite(msg: MessageDTO) {
    if (favIds.has(msg.id)) {
      setFavIds((prev) => {
        const next = new Set(prev);
        next.delete(msg.id);
        return next;
      });
      await fetch(`/api/favorites/${msg.id}`, { method: "DELETE" });
    } else {
      const res = await fetch("/api/favorites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageId: msg.id }),
      });
      if (res.ok) setFavIds((prev) => new Set(prev).add(msg.id));
    }
  }

  function toggleSelect(messageId: string) {
    setSelectedIds((prev) => {
      if (!prev) return prev;
      const next = new Set(prev);
      if (next.has(messageId)) next.delete(messageId);
      else next.add(messageId);
      return next;
    });
  }

  function confirmForward(targetConversationId: string) {
    if (!selectedIds || selectedIds.size === 0) return;
    const ids = messages.filter((m) => selectedIds.has(m.id)).map((m) => m.id);
    getSocket().emit("message:forward", { messageIds: ids, targetConversationId }, (res: { error?: string; count?: number }) => {
      if (res?.error) alert(res.error);
    });
    setShowForward(false);
    setSelectedIds(null);
  }

  const others = useMemo(() => members.filter((m) => m.userId !== me.id), [members, me.id]);

  function readCountFor(msg: MessageDTO) {
    return others.filter((m) => new Date(m.lastReadAt) >= new Date(msg.createdAt)).length;
  }

  const readReceiptData = useMemo(() => {
    if (!readReceiptFor) return null;
    const createdAt = new Date(readReceiptFor.createdAt);
    const readers: ReaderEntry[] = [];
    const unread: { id: string; name: string; avatarUrl: string | null }[] = [];
    for (const om of others) {
      const info = conversation.members.find((cm) => cm.userId === om.userId)?.user;
      if (!info) continue;
      if (new Date(om.lastReadAt) >= createdAt) {
        readers.push({ user: { id: info.id, name: info.name, avatarUrl: info.avatarUrl }, lastReadAt: om.lastReadAt });
      } else {
        unread.push({ id: info.id, name: info.name, avatarUrl: info.avatarUrl });
      }
    }
    return { readers, unread };
  }, [readReceiptFor, others, conversation.members]);

  const lastOwnId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].senderId === me.id && !messages[i].recalledAt && !messages[i].pending) return messages[i].id;
    }
    return null;
  }, [messages, me.id]);

  function readByAll(msg: MessageDTO) {
    const others = members.filter((m) => m.userId !== me.id);
    return others.length > 0 && others.every((m) => new Date(m.lastReadAt) >= new Date(msg.createdAt));
  }

  const peerOnline = conversation.type === "dm" && conversation.peer ? online.has(conversation.peer.id) : null;
  const typingNames = [...typingUsers]
    .map((id) => conversation.members.find((m) => m.userId === id)?.user.name ?? "对方")
    .join("、");

  return (
    <div className="flex h-full min-h-0">
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-zinc-200 bg-white/80 px-4 py-3 backdrop-blur-md dark:border-zinc-800 dark:bg-zinc-900/80">
          <div>
            <div className="font-medium text-zinc-900 dark:text-zinc-100">
              {conversation.name}
              {conversation.type === "group" && (
                <span className="ml-2 text-sm text-zinc-400 dark:text-zinc-500">({conversation.members.length} 人)</span>
              )}
            </div>
            <div className="flex h-4 items-center gap-1.5 text-xs text-zinc-400 dark:text-zinc-500">
              {typingUsers.size > 0 ? (
                <span className="flex items-center gap-1.5">
                  <span className="flex gap-0.5">
                    <span className="typing-dot h-1 w-1 rounded-full bg-blue-500" />
                    <span className="typing-dot h-1 w-1 rounded-full bg-blue-500" />
                    <span className="typing-dot h-1 w-1 rounded-full bg-blue-500" />
                  </span>
                  {typingNames} 正在输入
                </span>
              ) : peerOnline === true ? (
                <span className="flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-green-500" />
                  在线
                </span>
              ) : peerOnline === false ? (
                "离线"
              ) : null}
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={() => {
                setSearchOpen((v) => !v);
                setSearchQ("");
              }}
              title="搜索聊天记录"
              className="rounded-lg p-2 text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
            >
              <Search className="h-4.5 w-4.5" />
            </button>
            {conversation.type === "group" && (
              <button
                onClick={() => setShowPanel((v) => !v)}
                title="群信息"
                className="rounded-lg p-2 text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              >
                <Users className="h-4.5 w-4.5" />
              </button>
            )}
          </div>
        </header>

        {searchOpen && (
          <div className="border-b border-zinc-200 bg-white px-4 py-2 dark:border-zinc-800 dark:bg-zinc-900">
            <input
              autoFocus
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="搜索本会话的消息…"
              className="w-full rounded-lg border border-zinc-300 bg-transparent px-3 py-1.5 text-sm text-zinc-900 outline-none transition-shadow focus:ring-2 focus:ring-blue-500 dark:border-zinc-700 dark:text-zinc-100"
            />
          </div>
        )}

        <div
          ref={scrollRef}
          onScroll={onScroll}
          className="flex-1 space-y-3 overflow-y-auto bg-zinc-50 px-4 py-4 dark:bg-zinc-950"
        >
          {loadingMore && (
            <p className="flex items-center justify-center gap-1.5 text-center text-xs text-zinc-400 dark:text-zinc-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              加载中…
            </p>
          )}
          {!nextCursor && messages.length > 0 && (
            <p className="text-center text-xs text-zinc-300 dark:text-zinc-600">— 没有更多消息了 —</p>
          )}
          {messages.map((m, i) => {
            const prev = messages[i - 1];
            const showDay =
              !prev || new Date(prev.createdAt).toDateString() !== new Date(m.createdAt).toDateString();
            return (
              <div key={m.id} className={i === messages.length - 1 ? "animate-fade-in-up" : undefined}>
                {showDay && (
                  <div className="my-3 flex items-center gap-3">
                    <span className="h-px flex-1 bg-zinc-200 dark:bg-zinc-800" />
                    <span className="text-xs text-zinc-400 dark:text-zinc-500">{dayLabel(m.createdAt)}</span>
                    <span className="h-px flex-1 bg-zinc-200 dark:bg-zinc-800" />
                  </div>
                )}
                <MessageBubble
                  message={m}
                  isOwn={m.senderId === me.id}
                  meId={me.id}
                  showAvatar={conversation.type === "group" && m.senderId !== me.id}
                  isLastOwn={m.id === lastOwnId}
                  readByAll={m.id === lastOwnId ? readByAll(m) : false}
                  isGroup={conversation.type === "group"}
                  readCount={m.id === lastOwnId ? readCountFor(m) : 0}
                  otherCount={others.length}
                  selecting={selectedIds !== null}
                  selected={selectedIds?.has(m.id) ?? false}
                  favorited={favIds.has(m.id)}
                  editing={editingId === m.id}
                  onToggleSelect={() => toggleSelect(m.id)}
                  onRecall={() => recall(m.id)}
                  onReply={() => setReplyTo(m)}
                  onStartEdit={() => setEditingId(m.id)}
                  onSaveEdit={(content) => saveEdit(m.id, content)}
                  onCancelEdit={() => setEditingId(null)}
                  onReact={(emoji) => react(m.id, emoji)}
                  onStartForward={() => setSelectedIds(new Set([m.id]))}
                  onToggleFavorite={() => void toggleFavorite(m)}
                  onShowReaders={() => setReadReceiptFor(m)}
                />
              </div>
            );
          })}
        </div>

        {selectedIds !== null ? (
          <div className="flex items-center justify-between border-t border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900">
            <span className="text-sm text-zinc-500 dark:text-zinc-400">已选 {selectedIds.size} 条消息</span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setSelectedIds(null)}
                className="flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm text-zinc-500 transition-colors hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
                取消
              </button>
              <button
                onClick={() => setShowForward(true)}
                disabled={selectedIds.size === 0}
                className="flex items-center gap-1 rounded-lg bg-gradient-to-br from-blue-500 to-indigo-600 px-3 py-1.5 text-sm text-white transition-all hover:from-blue-600 hover:to-indigo-700 active:scale-95 disabled:opacity-40"
              >
                <Forward className="h-4 w-4" />
                转发
              </button>
            </div>
          </div>
        ) : (
          <MessageInput
            conversationId={convId}
            members={conversation.type === "group" ? conversation.members : undefined}
            meId={me.id}
            replyTo={replyTo}
            onCancelReply={() => setReplyTo(null)}
            onSend={send}
          />
        )}
      </div>

      {showPanel && conversation.type === "group" && (
        <GroupPanel
          conversation={conversation}
          me={me}
          online={online}
          onClose={() => setShowPanel(false)}
          onChanged={onChanged}
        />
      )}

      {showForward && (
        <ForwardDialog
          conversations={conversations}
          currentId={convId}
          count={selectedIds?.size ?? 0}
          onClose={() => setShowForward(false)}
          onConfirm={confirmForward}
        />
      )}

      {readReceiptData && (
        <ReadReceiptDialog
          readers={readReceiptData.readers}
          unread={readReceiptData.unread}
          onClose={() => setReadReceiptFor(null)}
        />
      )}
    </div>
  );
}
