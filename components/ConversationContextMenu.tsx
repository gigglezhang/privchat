"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { Bell, BellOff, Pin, PinOff, X } from "lucide-react";
import type { ConversationDTO } from "@/lib/types";

const MENU_W = 160;
const MENU_H = 132;

export default function ConversationContextMenu({
  conversation,
  x,
  y,
  onClose,
  onTogglePin,
  onToggleFold,
  onCloseConversation,
}: {
  conversation: ConversationDTO;
  x: number;
  y: number;
  onClose: () => void;
  onTogglePin: (id: string, pinned: boolean) => void;
  onToggleFold: (id: string, folded: boolean) => void;
  onCloseConversation: (id: string) => void;
}) {
  const pinned = Boolean(conversation.pinnedAt);
  const folded = Boolean(conversation.foldedAt);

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

  let left = x;
  if (left + MENU_W > window.innerWidth - 8) left = window.innerWidth - MENU_W - 8;
  if (left < 8) left = 8;
  let top = y;
  if (top + MENU_H > window.innerHeight - 8) top = window.innerHeight - MENU_H - 8;
  if (top < 8) top = 8;

  const itemClass =
    "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-zinc-700 transition-colors hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800";

  return createPortal(
    <div className="fixed inset-0 z-50" onClick={onClose} onContextMenu={(e) => e.preventDefault()}>
      <div
        style={{ top, left }}
        onClick={(e) => e.stopPropagation()}
        className="fixed w-40 rounded-xl border border-zinc-200 bg-white p-1 shadow-lg animate-zoom-in dark:border-zinc-700 dark:bg-zinc-900"
      >
        <button
          className={itemClass}
          onClick={() => {
            onTogglePin(conversation.id, !pinned);
            onClose();
          }}
        >
          {pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
          {pinned ? "取消置顶" : "置顶会话"}
        </button>
        <button
          className={itemClass}
          onClick={() => {
            onToggleFold(conversation.id, !folded);
            onClose();
          }}
        >
          {folded ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
          {folded ? "取消折叠" : "折叠会话"}
        </button>
        <button
          className={`${itemClass} text-red-500 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40`}
          onClick={() => {
            onCloseConversation(conversation.id);
            onClose();
          }}
        >
          <X className="h-4 w-4" />
          关闭会话
        </button>
      </div>
    </div>,
    document.body
  );
}
