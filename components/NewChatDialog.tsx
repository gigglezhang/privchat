"use client";

import { useEffect, useState } from "react";
import type { UserLite } from "@/lib/types";
import { cn } from "@/lib/utils";

export default function NewChatDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (conversationId: string) => void;
}) {
  const [q, setQ] = useState("");
  const [users, setUsers] = useState<UserLite[]>([]);
  const [selected, setSelected] = useState<UserLite[]>([]);
  const [groupName, setGroupName] = useState("");
  const [loading, setLoading] = useState(false);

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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={onClose}>
      <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <h2 className="mb-3 text-lg font-semibold">发起新聊天</h2>
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="按昵称或邮箱搜索用户…"
          className="w-full rounded-lg border px-3 py-2 outline-none focus:ring-2 focus:ring-blue-500"
        />

        {selected.length > 1 && (
          <input
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
            placeholder="群名称（可选）"
            className="mt-2 w-full rounded-lg border px-3 py-2 outline-none focus:ring-2 focus:ring-blue-500"
          />
        )}

        {selected.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {selected.map((u) => (
              <span key={u.id} className="rounded-full bg-blue-100 px-2 py-0.5 text-sm text-blue-700">
                {u.name}
              </span>
            ))}
          </div>
        )}

        <div className="mt-3 max-h-64 overflow-y-auto">
          {users.map((u) => {
            const checked = selected.some((s) => s.id === u.id);
            return (
              <button
                key={u.id}
                onClick={() => toggle(u)}
                className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-zinc-50", checked && "bg-blue-50")}
              >
                <div className="h-8 w-8 rounded-full bg-zinc-300 flex items-center justify-center text-sm text-zinc-600">
                  {u.name.slice(0, 1)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-medium">{u.name}</div>
                  <div className="truncate text-sm text-zinc-400">{u.email}</div>
                </div>
                {checked && <span className="text-blue-600">✓</span>}
              </button>
            );
          })}
          {q && users.length === 0 && <p className="py-4 text-center text-sm text-zinc-400">没有找到用户</p>}
        </div>

        <div className="mt-4 flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg px-4 py-2 text-zinc-500 hover:bg-zinc-100">取消</button>
          <button
            onClick={create}
            disabled={selected.length === 0 || loading}
            className="rounded-lg bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 disabled:opacity-40"
          >
            {loading ? "创建中…" : selected.length > 1 ? "创建群聊" : "开始聊天"}
          </button>
        </div>
      </div>
    </div>
  );
}
