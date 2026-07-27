"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import { User, Star, KeyRound, Moon, Sun, LogOut } from "lucide-react";

const MENU_W = 176;
const MENU_H = 238;

export default function UserMenu({
  x,
  y,
  dark,
  onToggleDark,
  onOpenFavorites,
  onOpenChangePassword,
  onClose,
}: {
  x: number;
  y: number;
  dark: boolean;
  onToggleDark: () => void;
  onOpenFavorites: () => void;
  onOpenChangePassword: () => void;
  onClose: () => void;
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
        className="fixed w-44 rounded-xl border border-zinc-200 bg-white p-1 shadow-lg animate-zoom-in dark:border-zinc-700 dark:bg-zinc-900"
      >
        <button
          className={itemClass}
          onClick={() => {
            onClose();
            router.push("/profile");
          }}
        >
          <User className="h-4 w-4" />
          个人资料
        </button>
        <button
          className={itemClass}
          onClick={() => {
            onOpenFavorites();
            onClose();
          }}
        >
          <Star className="h-4 w-4" />
          我的收藏
        </button>
        <button
          className={itemClass}
          onClick={() => {
            onOpenChangePassword();
            onClose();
          }}
        >
          <KeyRound className="h-4 w-4" />
          修改密码
        </button>
        <button
          className={itemClass}
          onClick={() => {
            onToggleDark();
            onClose();
          }}
        >
          {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          {dark ? "浅色模式" : "深色模式"}
        </button>
        <div className="my-1 h-px bg-zinc-200 dark:bg-zinc-700" />
        <button
          className={`${itemClass} text-red-500 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40`}
          onClick={() => {
            onClose();
            void signOut({ callbackUrl: "/login" });
          }}
        >
          <LogOut className="h-4 w-4" />
          退出登录
        </button>
      </div>
    </div>,
    document.body
  );
}
