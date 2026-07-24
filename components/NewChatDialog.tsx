"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import type { SearchUser, UserLite } from "@/lib/types";
import { displayName } from "@/lib/types";
import { getSocket } from "@/lib/socket";
import { cn } from "@/lib/utils";
import Avatar from "@/components/Avatar";

export default function NewChatDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (conversationId: string) => void;
}) {
  const [tab, setTab] = useState<"friends" | "add">("friends");
  const [friends, setFriends] = useState<UserLite[]>([]);
  const [q, setQ] = useState("");
  const [users, setUsers] = useState<SearchUser[]>([]);
  const [selected, setSelected] = useState<UserLite[]>([]);
  const [groupName, setGroupName] = useState("");
  const [loading, setLoading] = useState(false);
  const [friendFilter, setFriendFilter] = useState("");

  useEffect(() => {
    fetch("/api/friends")
      .then((res) => (res.ok ? res.json() : { friends: [] }))
      .then((data) => setFriends(data.friends));
  }, []);

  useEffect(() => {
    const t = setTimeout(async () => {
      if (!q.trim()) {
        setUsers([]);
        return;
      }
      const res = await fetch(`/api/users/search?q=${encodeURIComponent(q)}`);
      if (res.ok) setUsers((await res.json()).users);
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  function toggle(u: UserLite) {
    setSelected((prev) => (prev.some((s) => s.id === u.id) ? prev.filter((s) => s.id !== u.id) : [...prev, u]));
  }

  async function create() {
    if (selected.length === 0) return;
    setLoading(true);
    const body =
      selected.length === 1
        ? { type: "dm", userId: selected[0].id }
        : { type: "group", name: groupName.trim() || `${selected.map((s) => s.name).join("、")} 的群聊`, memberIds: selected.map((s) => s.id) };
    const res = await fetch("/api/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    setLoading(false);
    if (res.ok) {
      const data = await res.json();
      onCreated(data.id);
    } else {
      const data = await res.json().catch(() => ({}));
      alert(data.error ?? "创建失败");
    }
  }

  function sendRequest(u: SearchUser) {
    getSocket().emit("friend:request", { toUserId: u.id }, (ack: { error?: string; autoAccepted?: boolean }) => {
      if (ack?.error) {
        alert(ack.error);
        return;
      }
      setUsers((prev) =>
        prev.map((x) => (x.id === u.id ? { ...x, relation: ack.autoAccepted ? "friend" : "pending_sent" } : x))
      );
    });
  }

  function acceptRequest(u: SearchUser) {
    if (!u.requestId) return;
    getSocket().emit("friend:respond", { requestId: u.requestId, action: "accept" }, (ack: { error?: string }) => {
      if (ack?.error) {
        alert(ack.error);
        return;
      }
      setUsers((prev) => prev.map((x) => (x.id === u.id ? { ...x, relation: "friend" } : x)));
    });
  }

  const filteredFriends = friendFilter.trim()
    ? friends.filter((f) => f.name.toLowerCase().includes(friendFilter.trim().toLowerCase()) || f.email?.toLowerCase().includes(friendFilter.trim().toLowerCase()))
    : friends;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm animate-fade-in" onClick={onClose}>
      <div
        className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl animate-zoom-in dark:bg-zinc-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">发起新聊天</h2>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800 dark:hover:text-zinc-300"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="mb-3 flex gap-1 rounded-lg bg-zinc-100 p-1 dark:bg-zinc-800">
          <button
            onClick={() => setTab("friends")}
            className={cn(
              "flex-1 rounded-md py-1.5 text-sm transition-colors",
              tab === "friends"
                ? "bg-white font-medium shadow-sm text-zinc-900 dark:bg-zinc-900 dark:text-zinc-100"
                : "text-zinc-500 dark:text-zinc-400"
            )}
          >
            好友
          </button>
          <button
            onClick={() => setTab("add")}
            className={cn(
              "flex-1 rounded-md py-1.5 text-sm transition-colors",
              tab === "add"
                ? "bg-white font-medium shadow-sm text-zinc-900 dark:bg-zinc-900 dark:text-zinc-100"
                : "text-zinc-500 dark:text-zinc-400"
            )}
          >
            添加好友
          </button>
        </div>

        {tab === "friends" && (
          <>
            <input
              autoFocus
              value={friendFilter}
              onChange={(e) => setFriendFilter(e.target.value)}
              placeholder="筛选好友…"
              className="w-full rounded-lg border border-zinc-300 bg-transparent px-3 py-2 text-zinc-900 outline-none transition-shadow focus:ring-2 focus:ring-blue-500 dark:border-zinc-700 dark:text-zinc-100"
            />

            {selected.length > 1 && (
              <input
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="群名称（可选）"
                className="mt-2 w-full rounded-lg border border-zinc-300 bg-transparent px-3 py-2 text-zinc-900 outline-none transition-shadow focus:ring-2 focus:ring-blue-500 dark:border-zinc-700 dark:text-zinc-100"
              />
            )}

            {selected.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1">
                {selected.map((u) => (
                  <span key={u.id} className="rounded-full bg-blue-100 px-2 py-0.5 text-sm text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                    {u.name}
                  </span>
                ))}
              </div>
            )}

            <div className="mt-3 max-h-64 overflow-y-auto">
              {filteredFriends.map((u) => {
                const checked = selected.some((s) => s.id === u.id);
                return (
                  <button
                    key={u.id}
                    onClick={() => toggle(u)}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800",
                      checked && "bg-blue-50 dark:bg-blue-950/40"
                    )}
                  >
                    <Avatar name={u.name} avatarUrl={u.avatarUrl} size="sm" />
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-zinc-900 dark:text-zinc-100">{displayName(u)}</div>
                      <div className="truncate text-sm text-zinc-400 dark:text-zinc-500">
                        {u.remark && <span className="text-zinc-400 dark:text-zinc-500">原名：{u.name} · </span>}
                        {u.email}
                      </div>
                    </div>
                    {checked && <span className="text-blue-600 dark:text-blue-400">✓</span>}
                  </button>
                );
              })}
              {friends.length === 0 && (
                <p className="py-4 text-center text-sm text-zinc-400 dark:text-zinc-500">还没有好友，去「添加好友」找人吧</p>
              )}
              {friends.length > 0 && filteredFriends.length === 0 && (
                <p className="py-4 text-center text-sm text-zinc-400 dark:text-zinc-500">没有匹配的好友</p>
              )}
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={onClose}
                className="rounded-lg px-4 py-2 text-zinc-500 transition-colors hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
              >
                取消
              </button>
              <button
                onClick={create}
                disabled={selected.length === 0 || loading}
                className="rounded-lg bg-gradient-to-br from-blue-500 to-indigo-600 px-4 py-2 text-white transition-all hover:from-blue-600 hover:to-indigo-700 active:scale-95 disabled:opacity-40"
              >
                {loading ? "创建中…" : selected.length > 1 ? "创建群聊" : "开始聊天"}
              </button>
            </div>
          </>
        )}

        {tab === "add" && (
          <>
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="按昵称、用户名或邮箱搜索用户…"
              className="w-full rounded-lg border border-zinc-300 bg-transparent px-3 py-2 text-zinc-900 outline-none transition-shadow focus:ring-2 focus:ring-blue-500 dark:border-zinc-700 dark:text-zinc-100"
            />

            <div className="mt-3 max-h-64 overflow-y-auto">
              {users.map((u) => (
                <div key={u.id} className="flex w-full items-center gap-3 rounded-lg px-3 py-2">
                  <Link href={`/users/${u.id}`} title="查看资料" className="flex flex-1 min-w-0 items-center gap-3">
                    <Avatar name={u.name} avatarUrl={u.avatarUrl} size="sm" />
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-zinc-900 dark:text-zinc-100">{u.name}</div>
                      <div className="truncate text-sm text-zinc-400 dark:text-zinc-500">
                        {u.username ? `@${u.username} · ` : ""}{u.email}
                      </div>
                    </div>
                  </Link>
                  {u.relation === "none" && (
                    <button
                      onClick={() => sendRequest(u)}
                      className="rounded-lg bg-blue-600 px-3 py-1 text-sm text-white transition-colors hover:bg-blue-700"
                    >
                      加好友
                    </button>
                  )}
                  {u.relation === "pending_sent" && <span className="text-sm text-zinc-400 dark:text-zinc-500">等待同意</span>}
                  {u.relation === "pending_received" && (
                    <button
                      onClick={() => acceptRequest(u)}
                      className="rounded-lg bg-green-600 px-3 py-1 text-sm text-white transition-colors hover:bg-green-700"
                    >
                      接受
                    </button>
                  )}
                  {u.relation === "friend" && <span className="text-sm text-green-600 dark:text-green-400">已是好友</span>}
                </div>
              ))}
              {q && users.length === 0 && <p className="py-4 text-center text-sm text-zinc-400 dark:text-zinc-500">没有找到用户</p>}
              {!q && <p className="py-4 text-center text-sm text-zinc-400 dark:text-zinc-500">输入昵称或邮箱搜索用户</p>}
            </div>

            <div className="mt-4 flex justify-end">
              <button
                onClick={onClose}
                className="rounded-lg px-4 py-2 text-zinc-500 transition-colors hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
              >
                关闭
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
