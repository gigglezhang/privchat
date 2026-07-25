"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { Copy, Forward, Pencil, Reply, Star, Undo2 } from "lucide-react";
import type { MessageDTO } from "@/lib/types";
import { cn } from "@/lib/utils";
import { toast } from "@/components/Toast";

export const REACTION_EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🙏"] as const;

export default function MessageActionSheet({
  message,
  isOwn,
  favorited,
  canRecall,
  onClose,
  onReact,
  onReply,
  onStartEdit,
  onStartForward,
  onToggleFavorite,
  onRecall,
}: {
  message: MessageDTO;
  isOwn: boolean;
  favorited: boolean;
  canRecall: boolean;
  onClose: () => void;
  onReact: (emoji: string) => void;
  onReply: () => void;
  onStartEdit: () => void;
  onStartForward: () => void;
  onToggleFavorite: () => void;
  onRecall: () => void;
}) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const isText = message.type === "text";
  const canEdit = isOwn && isText;

  async function copy() {
    try {
      await navigator.clipboard.writeText(message.content);
      toast.success("已复制");
    } catch {
      toast.error("复制失败");
    }
    onClose();
  }

  const itemClass =
    "flex w-full items-center gap-3 px-4 py-3 text-left text-sm text-zinc-700 transition-colors active:bg-zinc-100 dark:text-zinc-200 dark:active:bg-zinc-800";

  return createPortal(
    <>
      <div className="fixed inset-0 z-[90] bg-black/50 animate-fade-in" onClick={onClose} />
      <div className="fixed inset-x-0 bottom-0 z-[95] rounded-t-2xl bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl animate-fade-in-up dark:bg-zinc-900">
        <div className="mx-auto mt-2 h-1 w-9 rounded-full bg-zinc-200 dark:bg-zinc-700" />
        <div className="flex items-center justify-center gap-1 px-4 py-3">
          {REACTION_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              onClick={() => {
                onReact(emoji);
                onClose();
              }}
              className="rounded-full p-2 text-2xl transition-transform active:scale-125"
            >
              {emoji}
            </button>
          ))}
        </div>
        <div className="border-t border-zinc-100 dark:border-zinc-800">
          <div className="py-1">
            <button
              onClick={() => {
                onReply();
                onClose();
              }}
              className={itemClass}
            >
              <Reply className="h-4.5 w-4.5 text-zinc-400" />
              引用
            </button>
            {canEdit && (
              <button
                onClick={() => {
                  onStartEdit();
                  onClose();
                }}
                className={itemClass}
              >
                <Pencil className="h-4.5 w-4.5 text-zinc-400" />
                编辑
              </button>
            )}
            <button
              onClick={() => {
                onStartForward();
                onClose();
              }}
              className={itemClass}
            >
              <Forward className="h-4.5 w-4.5 text-zinc-400" />
              转发
            </button>
            <button
              onClick={() => {
                onToggleFavorite();
                onClose();
              }}
              className={itemClass}
            >
              <Star className={cn("h-4.5 w-4.5", favorited ? "fill-amber-500 text-amber-500" : "text-zinc-400")} />
              {favorited ? "取消收藏" : "收藏"}
            </button>
            {isText && (
              <button onClick={() => void copy()} className={itemClass}>
                <Copy className="h-4.5 w-4.5 text-zinc-400" />
                复制
              </button>
            )}
            {canRecall && (
              <button
                onClick={() => {
                  onRecall();
                  onClose();
                }}
                className={cn(itemClass, "text-red-500 dark:text-red-400")}
              >
                <Undo2 className="h-4.5 w-4.5" />
                撤回
              </button>
            )}
          </div>
        </div>
      </div>
    </>,
    document.body
  );
}
