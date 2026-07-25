"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { Copy, Forward, Pencil, Reply, Star, Undo2 } from "lucide-react";
import type { MessageDTO } from "@/lib/types";
import { cn } from "@/lib/utils";
import { toast } from "@/components/Toast";
import { REACTION_EMOJIS } from "@/components/MessageActionSheet";

const MENU_W = 176;
const ITEM_H = 36;
const EMOJI_ROW_H = 44;

export default function MessageContextMenu({
  message,
  isOwn,
  favorited,
  canRecall,
  x,
  y,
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
  x: number;
  y: number;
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
    window.addEventListener("scroll", onClose, true);
    window.addEventListener("resize", onClose);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onClose, true);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose]);

  const isText = message.type === "text";
  const canEdit = isOwn && isText;
  const itemCount = 3 + (canEdit ? 1 : 0) + (isText ? 1 : 0) + (canRecall ? 1 : 0);
  const menuH = EMOJI_ROW_H + 9 + itemCount * ITEM_H + 8;

  let left = x;
  if (left + MENU_W > window.innerWidth - 8) left = window.innerWidth - MENU_W - 8;
  if (left < 8) left = 8;
  let top = y;
  if (top + menuH > window.innerHeight - 8) top = window.innerHeight - menuH - 8;
  if (top < 8) top = 8;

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
    "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-zinc-700 transition-colors hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800";

  return createPortal(
    <div className="fixed inset-0 z-50" onClick={onClose} onContextMenu={(e) => e.preventDefault()}>
      <div
        style={{ top, left, width: MENU_W }}
        onClick={(e) => e.stopPropagation()}
        className="fixed rounded-xl border border-zinc-200 bg-white p-1 shadow-lg animate-zoom-in dark:border-zinc-700 dark:bg-zinc-900"
      >
        <div className="flex items-center justify-center gap-0.5 border-b border-zinc-100 px-1 pb-1 dark:border-zinc-800">
          {REACTION_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              onClick={() => {
                onReact(emoji);
                onClose();
              }}
              className="rounded-full p-1 text-lg transition-transform hover:scale-125"
            >
              {emoji}
            </button>
          ))}
        </div>
        <div className="pt-1">
          <button
            className={itemClass}
            onClick={() => {
              onReply();
              onClose();
            }}
          >
            <Reply className="h-4 w-4 text-zinc-400" />
            引用
          </button>
          {canEdit && (
            <button
              className={itemClass}
              onClick={() => {
                onStartEdit();
                onClose();
              }}
            >
              <Pencil className="h-4 w-4 text-zinc-400" />
              编辑
            </button>
          )}
          <button
            className={itemClass}
            onClick={() => {
              onStartForward();
              onClose();
            }}
          >
            <Forward className="h-4 w-4 text-zinc-400" />
            转发
          </button>
          <button
            className={itemClass}
            onClick={() => {
              onToggleFavorite();
              onClose();
            }}
          >
            <Star className={cn("h-4 w-4", favorited ? "fill-amber-500 text-amber-500" : "text-zinc-400")} />
            {favorited ? "取消收藏" : "收藏"}
          </button>
          {isText && (
            <button onClick={() => void copy()} className={itemClass}>
              <Copy className="h-4 w-4 text-zinc-400" />
              复制
            </button>
          )}
          {canRecall && (
            <button
              className={cn(itemClass, "text-red-500 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40")}
              onClick={() => {
                onRecall();
                onClose();
              }}
            >
              <Undo2 className="h-4 w-4" />
              撤回
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
