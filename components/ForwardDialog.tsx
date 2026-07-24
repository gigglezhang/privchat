"use client";

import { useState } from "react";
import { X } from "lucide-react";
import type { ConversationDTO } from "@/lib/types";
import { cn } from "@/lib/utils";
import Avatar from "@/components/Avatar";

export default function ForwardDialog({
  conversations,
  currentId,
  count,
  onClose,
  onConfirm,
}: {
  conversations: ConversationDTO[];
  currentId: string;
  count: number;
  onClose: () => void;
  onConfirm: (targetConversationId: string) => void;
}) {
  const [filter, setFilter] = useState("");
  const [targetId, setTargetId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const list = conversations.filter((c) => {
    const name = c.type === "group" ? (c.name ?? "群聊") : (c.peer?.remark || c.peer?.name || "");
    return !filter.trim() || name.toLowerCase().includes(filter.trim().toLowerCase());
  });

  async function confirm() {
    if (!targetId || sending) return;
    setSending(true);
    onConfirm(targetId);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm animate-fade-in" onClick={onClose}>
      <div
        className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl animate-zoom-in dark:bg-zinc-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">转发 {count} 条消息到</h2>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800 dark:hover:text-zinc-300"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <input
          autoFocus
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="搜索会话…"
          className="w-full rounded-lg border border-zinc-300 bg-transparent px-3 py-2 text-zinc-900 outline-none transition-shadow focus:ring-2 focus:ring-blue-500 dark:border-zinc-700 dark:text-zinc-100"
        />

        <div className="mt-3 max-h-64 overflow-y-auto">
          {list.map((c) => {
            const name = c.type === "group" ? (c.name ?? "群聊") : (c.peer?.remark || c.peer?.name || "会话");
            const avatarUrl = c.type === "group" ? c.avatarUrl : (c.peer?.avatarUrl ?? null);
            const active = targetId === c.id;
            return (
              <button
                key={c.id}
                onClick={() => setTargetId(c.id)}
                className={cn(
                  "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800",
                  active && "bg-blue-50 dark:bg-blue-950/40"
                )}
              >
                <Avatar name={name} avatarUrl={avatarUrl} size="sm" />
                <div className="flex-1 min-w-0">
                  <div className="truncate font-medium text-zinc-900 dark:text-zinc-100">{name}</div>
                  <div className="text-sm text-zinc-400 dark:text-zinc-500">
                    {c.type === "group" ? `群聊 · ${c.members.length} 人` : "单聊"}
                    {c.id === currentId && " · 当前会话"}
                  </div>
                </div>
                {active && <span className="text-blue-600 dark:text-blue-400">✓</span>}
              </button>
            );
          })}
          {list.length === 0 && (
            <p className="py-4 text-center text-sm text-zinc-400 dark:text-zinc-500">没有匹配的会话</p>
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
            onClick={confirm}
            disabled={!targetId || sending}
            className="rounded-lg bg-gradient-to-br from-blue-500 to-indigo-600 px-4 py-2 text-white transition-all hover:from-blue-600 hover:to-indigo-700 active:scale-95 disabled:opacity-40"
          >
            {sending ? "转发中…" : "转发"}
          </button>
        </div>
      </div>
    </div>
  );
}
