"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { UserMinus, Pencil, Check, X } from "lucide-react";
import type { UserLite } from "@/lib/types";
import { displayName } from "@/lib/types";
import { getSocket, useSocketEvent } from "@/lib/socket";
import Avatar from "@/components/Avatar";
import HoverProfileCard from "@/components/UserHoverCard";
import { Skeleton } from "@/components/Skeleton";
import { toast } from "@/components/Toast";
import { confirmDialog } from "@/components/ConfirmDialog";
import { formatLastSeen } from "@/lib/format";

export default function FriendList({
  online,
  onOpenChat,
}: {
  online: Set<string>;
  onOpenChat: (userId: string) => void;
}) {
  const [friends, setFriends] = useState<UserLite[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/friends");
    if (res.ok) setFriends((await res.json()).friends);
    setLoaded(true);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  useSocketEvent("friend:accepted", () => void load());
  useSocketEvent("friend:removed", () => void load());

  function startEdit(u: UserLite) {
    setEditingId(u.id);
    setDraft(u.remark ?? "");
  }

  async function saveRemark(u: UserLite) {
    const remark = draft.trim();
    setSavingId(u.id);
    const res = await fetch(`/api/friends/${u.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ remark: remark || null }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    setSavingId(null);
    if (!res.ok) {
      toast.error(data.error ?? "保存备注失败");
      return;
    }
    setFriends((prev) => prev.map((f) => (f.id === u.id ? { ...f, remark: remark || null } : f)));
    setEditingId(null);
  }

  async function remove(u: UserLite) {
    const ok = await confirmDialog({
      title: "删除好友",
      description: `确定删除好友 ${displayName(u)} 吗？已有私聊会话会保留。`,
      confirmText: "删除",
      danger: true,
    });
    if (!ok) return;
    setRemovingId(u.id);
    getSocket().emit("friend:remove", { userId: u.id }, (ack: { error?: string }) => {
      setRemovingId(null);
      if (ack?.error) {
        toast.error(ack.error);
        return;
      }
      setFriends((prev) => prev.filter((f) => f.id !== u.id));
      toast.success("已删除好友");
    });
  }

  return (
    <div className="flex-1 overflow-y-auto py-1">
      {!loaded &&
        Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="flex items-center gap-3 px-4 py-3">
            <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3.5 w-2/5" />
              <Skeleton className="h-3 w-3/5" />
            </div>
          </div>
        ))}
      {loaded && friends.length === 0 && (
        <p className="p-4 text-center text-sm text-zinc-400 dark:text-zinc-500">
          还没有好友，去新聊天里添加吧
        </p>
      )}
      {friends.map((f) => {
        const isOnline = online.has(f.id);
        const editing = editingId === f.id;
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
            {editing ? (
              <div className="flex flex-1 items-center gap-1.5">
                <input
                  autoFocus
                  value={draft}
                  maxLength={30}
                  placeholder={f.name}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void saveRemark(f);
                    if (e.key === "Escape") setEditingId(null);
                  }}
                  className="w-full rounded border border-blue-500 bg-white px-2 py-1 text-sm text-zinc-900 outline-none dark:bg-zinc-800 dark:text-zinc-100"
                />
                <button
                  onClick={() => void saveRemark(f)}
                  disabled={savingId === f.id}
                  title="保存"
                  className="shrink-0 rounded p-1 text-blue-600 hover:bg-blue-50 disabled:opacity-40 dark:hover:bg-blue-950"
                >
                  <Check className="h-4 w-4" />
                </button>
                <button
                  onClick={() => setEditingId(null)}
                  title="取消"
                  className="shrink-0 rounded p-1 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <button onClick={() => onOpenChat(f.id)} className="flex flex-1 min-w-0 items-center text-left">
                <div className="flex-1 min-w-0">
                  <div className="truncate font-medium text-zinc-900 dark:text-zinc-100">{displayName(f)}</div>
                  <div className="truncate text-sm text-zinc-500 dark:text-zinc-400">
                    {f.remark && <span className="text-zinc-400 dark:text-zinc-500">原名：{f.name} · </span>}
                    {isOnline ? "在线" : formatLastSeen(f.lastSeenAt)}
                  </div>
                </div>
              </button>
            )}
            <div className="flex shrink-0 items-center gap-0.5 transition-opacity md:opacity-0 md:group-hover:opacity-100">
              {!editing && (
                <button
                  onClick={() => startEdit(f)}
                  title="设置备注"
                  className="rounded-lg p-1.5 text-zinc-400 hover:text-blue-600 dark:text-zinc-500 dark:hover:text-blue-400"
                >
                  <Pencil className="h-4 w-4" />
                </button>
              )}
              <button
                onClick={() => remove(f)}
                disabled={removingId === f.id}
                title="删除好友"
                className="rounded-lg p-1.5 text-zinc-400 hover:text-red-500 disabled:opacity-40 dark:text-zinc-500"
              >
                <UserMinus className="h-4 w-4" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
