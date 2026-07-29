"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Search, Users, Loader2, Forward, X, MessageCircle, ArrowLeft, Layers } from "lucide-react";
import { getSocket, useSocketEvent } from "@/lib/socket";
import type { AttachmentDTO, ConversationDTO, MessageDTO, UserLite } from "@/lib/types";
import MessageBubble from "@/components/MessageBubble";
import MessageInput from "@/components/MessageInput";
import GroupPanel from "@/components/GroupPanel";
import ForwardDialog from "@/components/ForwardDialog";
import ReadReceiptDialog, { type ReaderEntry } from "@/components/ReadReceiptDialog";
import { Skeleton } from "@/components/Skeleton";
import { toast } from "@/components/Toast";
import Button from "@/components/ui/Button";
import IconButton from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";

type MemberState = { userId: string; lastReadAt: string };

let tempIdSeq = 0;

function nextTempId() {
  tempIdSeq += 1;
  return `temp-${Date.now()}-${tempIdSeq}`;
}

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
  onBack,
}: {
  conversation: ConversationDTO;
  me: UserLite;
  online: Set<string>;
  conversations: ConversationDTO[];
  initialSearch?: string;
  onReadSent: () => void;
  onChanged: () => void;
  onBack: () => void;
}) {
  const [messages, setMessages] = useState<MessageDTO[]>([]);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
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
  const [forwardMode, setForwardMode] = useState<"single" | "merged">("single");
  const [readReceiptFor, setReadReceiptFor] = useState<MessageDTO | null>(null);
  const [favIds, setFavIds] = useState<Set<string>>(new Set());

  const scrollRef = useRef<HTMLDivElement>(null);
  const stickBottom = useRef(true);
  const typingTimers = useRef<Map<string, NodeJS.Timeout>>(new Map());

  const convId = conversation.id;
  const loadKey = `${convId} ${searchQ}`;
  const initialLoading = loadedKey !== loadKey;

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
      setLoadedKey(loadKey);
      emitRead();
    })();
  }, [loadMessages, emitRead, scrollToBottom, searchQ, loadKey]);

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

  useSocketEvent("message:edited", ({ messageId, conversationId, content, editedAt }: { messageId: string; conversationId: string; content: string; editedAt: string | null }) => {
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
      setMessages((prev) => {
        const existing = new Set(prev.map((m) => m.id));
        const older = data.messages.filter((m) => !existing.has(m.id));
        return [...older, ...prev];
      });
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

  function dispatchSend(
    payload: { type: string; content: string; attachments?: AttachmentDTO[]; mentionIds?: string[] },
    replyToId: string | null,
    replyToSnap: MessageDTO["replyTo"]
  ) {
    const { type, content, attachments = [], mentionIds = [] } = payload;
    const socket = getSocket();
    const tempId = nextTempId();
    const optimistic: MessageDTO = {
      id: tempId,
      conversationId: convId,
      senderId: me.id,
      type: type as MessageDTO["type"],
      content,
      replyToId,
      mentionIds,
      replyTo: replyToSnap ?? null,
      recalledAt: null,
      editedAt: null,
      reactions: [],
      createdAt: new Date().toISOString(),
      sender: { id: me.id, name: me.name, avatarUrl: me.avatarUrl },
      attachments,
      pending: true,
    };
    setMessages((prev) => [...prev, optimistic]);
    setTimeout(() => scrollToBottom(true), 0);
    socket.emit(
      "message:send",
      { conversationId: convId, type, content, replyToId: replyToId ?? undefined, attachments, mentionIds },
      (res: { message?: MessageDTO; error?: string }) => {
        if (res?.message) {
          const real = res.message;
          setMessages((prev) =>
            prev
              .filter((m) => m.id !== real.id)
              .map((m) => (m.id === tempId ? { ...real, replyTo: optimistic.replyTo } : m))
          );
        } else {
          setMessages((prev) =>
            prev.map((m) => (m.id === tempId ? { ...m, pending: false, failed: true } : m))
          );
          toast.error(res?.error ?? "发送失败");
        }
      }
    );
  }

  function send(payload: { type: string; content: string; attachments?: AttachmentDTO[]; mentionIds?: string[] }) {
    const snap = replyTo
      ? { id: replyTo.id, content: replyTo.content, type: replyTo.type, recalledAt: replyTo.recalledAt, sender: { name: replyTo.sender.name } }
      : null;
    dispatchSend(payload, replyTo?.id ?? null, snap);
    setReplyTo(null);
  }

  function resendFailed(m: MessageDTO) {
    setMessages((prev) => prev.filter((x) => x.id !== m.id));
    dispatchSend(
      { type: m.type, content: m.content, attachments: m.attachments, mentionIds: m.mentionIds },
      m.replyToId,
      m.replyTo ?? null
    );
  }

  function discardFailed(messageId: string) {
    setMessages((prev) => prev.filter((x) => x.id !== messageId));
  }

  function recall(messageId: string) {
    getSocket().emit("message:recall", { messageId }, (res: { error?: string }) => {
      if (res?.error) toast.error(res.error);
    });
  }

  function saveEdit(messageId: string, content: string) {
    getSocket().emit("message:edit", { messageId, content }, (res: { error?: string }) => {
      if (res?.error) toast.error(res.error);
    });
    setEditingId(null);
  }

  function react(messageId: string, emoji: string) {
    getSocket().emit("message:react", { messageId, emoji }, (res: { error?: string }) => {
      if (res?.error) toast.error(res.error);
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
      if (res.ok) {
        setFavIds((prev) => new Set(prev).add(msg.id));
        toast.success("已收藏");
      } else {
        toast.error("收藏失败");
      }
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
    const event = forwardMode === "merged" ? "message:forward-merged" : "message:forward";
    getSocket().emit(event, { messageIds: ids, targetConversationId }, (res: { error?: string; count?: number }) => {
      if (res?.error) toast.error(res.error);
      else toast.success(forwardMode === "merged" ? "已合并转发" : `已转发 ${res?.count ?? ids.length} 条消息`);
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
      if (messages[i].senderId === me.id && !messages[i].recalledAt && !messages[i].pending && !messages[i].failed) return messages[i].id;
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
        <header className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-zinc-200 bg-white/80 px-4 py-3 backdrop-blur-md dark:border-zinc-800 dark:bg-zinc-900/80">
          <div className="flex min-w-0 items-center gap-1">
            <IconButton icon={<ArrowLeft />} title="返回" onClick={onBack} className="-ml-2 shrink-0 md:hidden" />
            <div className="min-w-0">
              <div className="truncate font-medium text-zinc-900 dark:text-zinc-100">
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
          </div>
          <div className="flex items-center gap-1">
            <IconButton
              icon={<Search />}
              title="搜索聊天记录"
              onClick={() => {
                setSearchOpen((v) => !v);
                setSearchQ("");
              }}
            />
            {conversation.type === "group" && (
              <IconButton icon={<Users />} title="群信息" onClick={() => setShowPanel((v) => !v)} />
            )}
          </div>
        </header>

        {searchOpen && (
          <div className="border-b border-zinc-200 bg-white px-4 py-2 dark:border-zinc-800 dark:bg-zinc-900">
            <Input
              autoFocus
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="搜索本会话的消息…"
              className="py-1.5"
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
              <Loader2 className="h-4 w-4 animate-spin" />
              加载中…
            </p>
          )}
          {!nextCursor && messages.length > 0 && (
            <p className="text-center text-xs text-zinc-400 dark:text-zinc-500">— 没有更多消息了 —</p>
          )}
          {initialLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 6 }).map((_, i) =>
                i % 2 === 0 ? (
                  <div key={i} className="flex items-end gap-2">
                    <Skeleton className="h-9 w-9 shrink-0 rounded-full" />
                    <Skeleton className="h-9 w-48 rounded-2xl" />
                  </div>
                ) : (
                  <div key={i} className="flex justify-end">
                    <Skeleton className="h-9 w-40 rounded-2xl" />
                  </div>
                )
              )}
            </div>
          ) : messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2">
              <MessageCircle className="h-10 w-10 text-zinc-300 dark:text-zinc-600" />
              <p className="text-sm text-zinc-400 dark:text-zinc-500">还没有消息，发条消息开始聊天吧</p>
            </div>
          ) : (
            messages.map((m, i) => {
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
                  onResend={() => resendFailed(m)}
                  onDiscardFailed={() => discardFailed(m.id)}
                />
              </div>
            );
            })
          )}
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
              <Button
                variant="secondary"
                onClick={() => { setForwardMode("single"); setShowForward(true); }}
                disabled={selectedIds.size === 0}
                className="px-3 py-1.5"
              >
                <Forward />
                逐条转发
              </Button>
              <Button
                onClick={() => { setForwardMode("merged"); setShowForward(true); }}
                disabled={selectedIds.size === 0}
                className="px-3 py-1.5"
              >
                <Layers />
                合并转发
              </Button>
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
            onHeightChange={() => {
              if (stickBottom.current) setTimeout(() => scrollToBottom(), 0);
            }}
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
