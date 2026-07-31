"use client";

import { useEffect } from "react";
import { Briefcase, Gamepad2 } from "lucide-react";
import { toggleTheme, useTheme } from "@/lib/useTheme";
import { cn } from "@/lib/cn";

export default function ThemeToggle() {
  const office = useTheme() === "office";

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "`" || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      e.preventDefault();
      toggleTheme();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <button
      type="button"
      onClick={() => toggleTheme()}
      title={office ? "切回游戏界面（反引号 `）" : "一键伪装成办公界面（反引号 `）"}
      className={cn(
        "fixed right-5 z-50 flex items-center gap-2 rounded-full border py-2 pl-3 pr-3.5 text-sm font-medium shadow-lg backdrop-blur transition-all duration-200 hover:-translate-y-0.5 active:translate-y-0 active:scale-95",
        office ? "bottom-10" : "bottom-5",
        office
          ? "border-line bg-surface/95 text-t2 shadow-black/5 hover:border-brand hover:text-brand"
          : "border-surface-3 bg-surface/90 text-t2 shadow-black/40 hover:border-brand hover:text-brand-text"
      )}
    >
      {office ? <Gamepad2 className="h-4 w-4" /> : <Briefcase className="h-4 w-4" />}
      <span>{office ? "恢复游戏" : "伪装"}</span>
      <kbd
        className={cn(
          "rounded border px-1 font-sans text-[10px] leading-4",
          office ? "border-line text-t4" : "border-surface-3 text-t4"
        )}
      >
        `
      </kbd>
    </button>
  );
}
