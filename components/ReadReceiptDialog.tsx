"use client";

import { X } from "lucide-react";
import type { UserLite } from "@/lib/types";
import Avatar from "@/components/Avatar";

export type ReaderEntry = {
  user: Pick<UserLite, "id" | "name" | "avatarUrl">;
  lastReadAt: string;
};

export default function ReadReceiptDialog({
  readers,
  unread,
  onClose,
}: {
  readers: ReaderEntry[];
  unread: Pick<UserLite, "id" | "name" | "avatarUrl">[];
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm animate-fade-in" onClick={onClose}>
      <div
        className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl animate-zoom-in dark:bg-zinc-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">已读回执</h2>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800 dark:hover:text-zinc-300"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto">
          <p className="mb-1 text-xs font-medium text-zinc-400 dark:text-zinc-500">已读（{readers.length}）</p>
          {readers.map((r) => (
            <div key={r.user.id} className="flex items-center gap-3 rounded-lg px-2 py-1.5">
              <Avatar name={r.user.name} avatarUrl={r.user.avatarUrl} size="xs" />
              <span className="flex-1 truncate text-sm text-zinc-900 dark:text-zinc-100">{r.user.name}</span>
              <span className="text-xs text-zinc-400 dark:text-zinc-500">
                {new Date(r.lastReadAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}
              </span>
            </div>
          ))}
          {readers.length === 0 && (
            <p className="px-2 py-1 text-sm text-zinc-400 dark:text-zinc-500">暂无</p>
          )}

          <p className="mb-1 mt-3 text-xs font-medium text-zinc-400 dark:text-zinc-500">未读（{unread.length}）</p>
          {unread.map((u) => (
            <div key={u.id} className="flex items-center gap-3 rounded-lg px-2 py-1.5 opacity-70">
              <Avatar name={u.name} avatarUrl={u.avatarUrl} size="xs" />
              <span className="flex-1 truncate text-sm text-zinc-900 dark:text-zinc-100">{u.name}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
