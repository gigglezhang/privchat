"use client";

import { useCallback, useEffect, useState } from "react";
import { Star, Trash2, X } from "lucide-react";
import type { FavoriteDTO } from "@/lib/types";
import { messagePreview } from "@/lib/notify";
import Avatar from "@/components/Avatar";

export default function FavoritesDialog({
  onClose,
  onOpenConversation,
}: {
  onClose: () => void;
  onOpenConversation: (conversationId: string) => void;
}) {
  const [items, setItems] = useState<FavoriteDTO[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (cursor?: string) => {
    setLoading(true);
    const params = cursor ? `?cursor=${cursor}` : "";
    const res = await fetch(`/api/favorites${params}`);
    setLoading(false);
    if (!res.ok) return;
    const data = (await res.json()) as { favorites: FavoriteDTO[]; nextCursor: string | null };
    setItems((prev) => (cursor ? [...prev, ...data.favorites] : data.favorites));
    setNextCursor(data.nextCursor);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  async function remove(f: FavoriteDTO) {
    setItems((prev) => prev.filter((x) => x.id !== f.id));
    await fetch(`/api/favorites/${f.message.id}`, { method: "DELETE" });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm animate-fade-in" onClick={onClose}>
      <div
        className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl animate-zoom-in dark:bg-zinc-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            <Star className="h-5 w-5 fill-amber-400 text-amber-400" />
            我的收藏
          </h2>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800 dark:hover:text-zinc-300"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto">
          {items.map((f) => (
            <div
              key={f.id}
              className="group flex w-full items-center gap-3 rounded-lg px-3 py-2 transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800"
            >
              <button
                onClick={() => onOpenConversation(f.conversationId)}
                className="flex flex-1 min-w-0 items-center gap-3 text-left"
              >
                <Avatar name={f.message.sender.name} avatarUrl={f.message.sender.avatarUrl} size="sm" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-baseline gap-2">
                    <span className="truncate font-medium text-zinc-900 dark:text-zinc-100">
                      {f.message.sender.name}
                    </span>
                    <span className="shrink-0 text-xs text-zinc-400 dark:text-zinc-500">
                      {new Date(f.createdAt).toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" })}
                    </span>
                  </div>
                  <div className="truncate text-sm text-zinc-500 dark:text-zinc-400">{messagePreview(f.message)}</div>
                  <div className="text-xs text-zinc-400 dark:text-zinc-500">来自：{f.conversationName}</div>
                </div>
              </button>
              <button
                onClick={() => void remove(f)}
                title="删除收藏"
                className="rounded-lg p-1.5 text-zinc-300 opacity-0 transition-all group-hover:opacity-100 hover:bg-red-50 hover:text-red-500 dark:text-zinc-600 dark:hover:bg-red-950/50"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
          {!loading && items.length === 0 && (
            <p className="py-8 text-center text-sm text-zinc-400 dark:text-zinc-500">
              还没有收藏，hover 消息点 ★ 收藏
            </p>
          )}
          {loading && <p className="py-4 text-center text-sm text-zinc-400 dark:text-zinc-500">加载中…</p>}
          {nextCursor && !loading && (
            <button
              onClick={() => void load(nextCursor)}
              className="w-full rounded-lg py-2 text-sm text-blue-600 transition-colors hover:bg-zinc-50 dark:text-blue-400 dark:hover:bg-zinc-800"
            >
              加载更多
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
