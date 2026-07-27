"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { MessageSquare, UserRound, Pencil, UserMinus } from "lucide-react";
import type { UserLite } from "@/lib/types";

const MENU_W = 160;
const MENU_H = 180;

export default function FriendContextMenu({
  friend,
  x,
  y,
  onClose,
  onOpenChat,
  onEditRemark,
  onRemove,
}: {
  friend: UserLite;
  x: number;
  y: number;
  onClose: () => void;
  onOpenChat: (userId: string) => void;
  onEditRemark: (friend: UserLite) => void;
  onRemove: (friend: UserLite) => void;
}) {
  const router = useRouter();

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
            onClose();
            onOpenChat(friend.id);
          }}
        >
          <MessageSquare className="h-4 w-4" />
          发消息
        </button>
        <button
          className={itemClass}
          onClick={() => {
            onClose();
            router.push(`/users/${friend.id}`);
          }}
        >
          <UserRound className="h-4 w-4" />
          查看资料
        </button>
        <button
          className={itemClass}
          onClick={() => {
            onEditRemark(friend);
            onClose();
          }}
        >
          <Pencil className="h-4 w-4" />
          设置备注
        </button>
        <div className="my-1 h-px bg-zinc-200 dark:bg-zinc-700" />
        <button
          className={`${itemClass} text-red-500 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40`}
          onClick={() => {
            onRemove(friend);
            onClose();
          }}
        >
          <UserMinus className="h-4 w-4" />
          删除好友
        </button>
      </div>
    </div>,
    document.body
  );
}
