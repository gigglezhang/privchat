"use client";

import { useEffect } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import IconButton from "@/components/ui/IconButton";

const widths = {
  sm: "max-w-sm",
  md: "max-w-md",
  lg: "max-w-lg",
};

export function Dialog({
  open,
  onClose,
  title,
  headerRight,
  width = "md",
  position = "center",
  zIndex = 50,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  headerRight?: React.ReactNode;
  width?: "sm" | "md" | "lg";
  position?: "center" | "top";
  zIndex?: number;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className={cn(
        "fixed inset-0 flex justify-center bg-black/40 backdrop-blur-sm animate-fade-in",
        position === "center" ? "items-center" : "items-start pt-16 md:pt-24"
      )}
      style={{ zIndex }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        className={cn(
          "w-full mx-4 max-h-[85dvh] overflow-hidden flex flex-col rounded-2xl bg-white shadow-xl animate-zoom-in dark:bg-zinc-900",
          widths[width]
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
          <h2 className="flex-1 min-w-0 text-base font-semibold text-zinc-900 dark:text-zinc-100">{title}</h2>
          <div className="flex items-center gap-1">
            {headerRight}
            <IconButton icon={<X className="h-4.5 w-4.5" />} title="关闭" onClick={onClose} />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-4">{children}</div>
      </div>
    </div>
  );
}
