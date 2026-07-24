"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { UserMinus, Pencil, Check, X } from "lucide-react";
import type { UserLite } from "@/lib/types";
import { displayName } from "@/lib/types";
import { getSocket, useSocketEvent } from "@/lib/socket";
import Avatar from "@/components/Avatar";
import HoverProfileCard from "@/components/UserHoverCard";

function formatLastSeen(iso?: string | null) {
  if (!iso) return "离线";
  const d = new Date(iso);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  return sameDay
    ? d.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" });
}

export default function FriendList({
  online,
  onOpenChat,
}: {
  online: Set<string>;
  onOpenChat: (userId: string) => void;
}) {
  const [friends, setFriends] = useState<UserLite[]>([]);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/friends");
    if (res.ok) setFriends((await res.json()).friends);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  useSocketEvent("friend:accepted", () => void load());
  useSocketEvent("friend:removed", () => void load());

  function remove(u: UserLite) {
    if (!confirm(`确定删除好友 ${displayName(u)} 吗？已有私聊会话会保留。`)) return;
    setRemovingId(u.id);
    getSocket().emit("friend:remove", { userId: u.id }, (ack: { error?: string }) => {
      setRemovingId(null);
      if (ack?.error) {
        alert(ack.error);
        return;
      }
      setFriends((prev) => prev.filter((f) => f.id !== u.id));
    });
  }

  return (
    <div className="flex-1 overflow-y-auto py-1">
      {friends.length === 0 && (
        <p className="p-4 text-center text-sm text-zinc-400 dark:text-zinc-500">
          还没有好友，去新聊天里添加吧
        </p>
      )}
      {friends.map((f) => {
        const isOnline = online.has(f.id);
  async function saveRemark(u: UserLite) {
    const remark = draft.trim();
    const res = await fetch(`/api/friends/${u.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ remark: remark || null }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      alert(data.error ?? "保存备注失败");
      return;
    }
    setFriends((prev) => prev.map((f) => (f.id === u.id ? { ...f, remark: remark || null } : f)));
    setEditingId(null);
  }

  function remove2(u: UserLite) {
    remove(u);
  }
  void remove2;

  return (
          <div
            key={f.id}
            className="group relative flex w-full items-center gap-3 px-4 py-3 transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800/60"
          >
            <HoverProfileCard userId={f.id} online={isOnline} fallback={{ name: f.name, avatarUrl: f.avatarUrl }}>
              <Link href={`/users/${f.id}`} title="查看资料" className="relative block shrink-0">
                <Avatar name={f.name} avatarUrl={f.avatarUrl} size="md" />
                {isOnline && (
                  <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full bg-green-500 border-2 border-white dark:border-zinc-900" />
                )}
              </Link>
            </HoverProfileCard>
            <button onClick={() => onOpenChat(f.id)} className="flex flex-1 min-w-0 items-center text-left">
              <div className="flex-1 min-w-0">
                <div className="truncate font-medium text-zinc-900 dark:text-zinc-100">{f.name}</div>
                <div className="truncate text-sm text-zinc-500 dark:text-zinc-400">
                  {isOnline ? "在线" : formatLastSeen(f.lastSeenAt)}
                </div>
              </div>
            </button>
            <button
              onClick={() => remove(f)}
              disabled={removingId === f.id}
              title="删除好友"
              className="shrink-0 rounded-lg p-1.5 text-zinc-400 opacity-0 transition-opacity hover:text-red-500 group-hover:opacity-100 disabled:opacity-40 dark:text-zinc-500"
            >
              <UserMinus className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
