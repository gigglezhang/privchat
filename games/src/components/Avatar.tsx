"use client";

import { cn } from "@/lib/cn";

const PALETTES = [
  "from-rose-400 to-pink-600",
  "from-orange-400 to-amber-600",
  "from-emerald-400 to-teal-600",
  "from-sky-400 to-blue-600",
  "from-indigo-400 to-violet-600",
  "from-fuchsia-400 to-purple-600",
  "from-lime-400 to-green-600",
  "from-cyan-400 to-sky-600",
];

function hashName(name: string) {
  let h = 0;
  for (let i = 0; i < name.length; i++) {
    h = (h * 31 + name.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

export default function Avatar({
  name,
  avatarUrl,
  size = "md",
  href,
  className,
}: {
  name: string;
  avatarUrl?: string | null;
  size?: "xs" | "sm" | "md" | "lg";
  href?: string;
  className?: string;
}) {
  const palette = PALETTES[hashName(name) % PALETTES.length];
  const sizeClass = cn(
    size === "xs" && "h-6 w-6 text-xs",
    size === "sm" && "h-8 w-8 text-xs",
    size === "md" && "h-10 w-10 text-sm",
    size === "lg" && "h-16 w-16 text-xl"
  );
  const inner = avatarUrl ? (
    <img
      src={avatarUrl}
      alt={name}
      className={cn("shrink-0 select-none rounded-full object-cover", sizeClass, className)}
    />
  ) : (
    <div
      className={cn(
        "flex shrink-0 select-none items-center justify-center rounded-full bg-gradient-to-br font-medium text-white",
        palette,
        sizeClass,
        className
      )}
    >
      {name.slice(0, 1)}
    </div>
  );
  if (!href) return inner;
  return (
    <a href={href} target="_blank" rel="noreferrer" title={`查看 ${name} 的资料`} className="shrink-0 transition-opacity hover:opacity-80">
      {inner}
    </a>
  );
}
