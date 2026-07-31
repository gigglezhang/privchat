"use client";

import type { ComponentType, ReactNode } from "react";
import {
  BarChart3,
  Bold,
  Check,
  Circle,
  Clock,
  Eraser,
  Filter,
  Italic,
  List,
  Mic,
  MoreHorizontal,
  MousePointer2,
  Pen,
  PenTool,
  Redo2,
  Share,
  Sigma,
  Square,
  StickyNote,
  Table2,
  Type,
  Underline,
  Undo2,
  Users,
  Video,
  Vote,
} from "lucide-react";
import { useTheme } from "@/lib/useTheme";
import { cn } from "@/lib/cn";

export type ChromeVariant = "board" | "sheet" | "vote";

type IconType = ComponentType<{ className?: string }>;

const META: Record<
  ChromeVariant,
  { icon: IconType; iconBg: string; title: string; tag: string; tools: IconType[]; status: string; right: string }
> = {
  board: {
    icon: PenTool,
    iconBg: "bg-[#0fc6c2]",
    title: "无标题白板",
    tag: "飞书白板",
    tools: [MousePointer2, Pen, Square, Circle, Type, StickyNote, Eraser],
    status: "白板 · 24 个元素",
    right: "缩放 100%",
  },
  sheet: {
    icon: Table2,
    iconBg: "bg-[#3370ff]",
    title: "项目台账",
    tag: "飞书多维表格",
    tools: [Table2, Filter, Sigma, BarChart3, List],
    status: "就绪 · 128 条记录",
    right: "字数 2,048",
  },
  vote: {
    icon: Vote,
    iconBg: "bg-[#7048e8]",
    title: "议题表决",
    tag: "飞书会议",
    tools: [Mic, Video, Users, Clock],
    status: "会议进行中",
    right: "已录制 00:12:36",
  },
};

const COLLABORATORS = [
  { initial: "张", cls: "bg-[#3370ff]" },
  { initial: "李", cls: "bg-[#0fc6c2]" },
  { initial: "王", cls: "bg-[#ff7d00]" },
];

function ToolbarBtn({ Icon, active = false }: { Icon: IconType; active?: boolean }) {
  return (
    <button
      type="button"
      tabIndex={-1}
      className={cn(
        "flex h-7 w-7 items-center justify-center rounded-md transition-colors",
        active ? "bg-brand-soft text-brand" : "text-t3 hover:bg-surface-2 hover:text-t1"
      )}
    >
      <Icon className="h-4 w-4" />
    </button>
  );
}

export default function OfficeChrome({
  variant,
  status,
  children,
}: {
  variant: ChromeVariant;
  status?: string;
  children: ReactNode;
}) {
  const office = useTheme() === "office";
  if (!office) return <>{children}</>;

  const meta = META[variant];
  const Icon = meta.icon;

  return (
    <div className="office-shell flex flex-col bg-app">
      <header className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-line bg-surface px-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-white", meta.iconBg)}>
            <Icon className="h-3.5 w-3.5" />
          </span>
          <span className="truncate text-sm font-medium text-t1">{meta.title}</span>
          <span className="hidden text-xs text-t4 sm:inline">{meta.tag}</span>
          <span className="hidden items-center gap-0.5 text-xs text-t4 md:flex">
            <Check className="h-3 w-3 text-success" />
            已保存
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-2.5">
          <div className="hidden -space-x-1.5 sm:flex">
            {COLLABORATORS.map((c) => (
              <span
                key={c.initial}
                className={cn(
                  "flex h-6 w-6 items-center justify-center rounded-full border-2 border-surface text-[10px] font-medium text-white",
                  c.cls
                )}
              >
                {c.initial}
              </span>
            ))}
          </div>
          <button
            type="button"
            tabIndex={-1}
            className="rounded-lg bg-brand px-3 py-1 text-xs font-medium text-white transition-opacity hover:opacity-90"
          >
            分享
          </button>
          <button type="button" tabIndex={-1} className="rounded-lg p-1.5 text-t3 transition-colors hover:bg-surface-2">
            <MoreHorizontal className="h-4 w-4" />
          </button>
        </div>
      </header>

      <div className="flex h-9 shrink-0 items-center gap-0.5 border-b border-line bg-surface px-3">
        <ToolbarBtn Icon={Undo2} />
        <ToolbarBtn Icon={Redo2} />
        <span className="mx-1.5 h-4 w-px bg-line" />
        {meta.tools.map((T, i) => (
          <ToolbarBtn key={i} Icon={T} active={variant === "board" && i === 1} />
        ))}
        <span className="mx-1.5 h-4 w-px bg-line" />
        <ToolbarBtn Icon={Bold} />
        <ToolbarBtn Icon={Italic} />
        <ToolbarBtn Icon={Underline} />
        <span className="ml-auto hidden text-xs text-t4 lg:inline">最近编辑：刚刚</span>
      </div>

      <div className="relative min-h-0 flex-1 overflow-y-auto">{children}</div>

      <footer className="flex h-7 shrink-0 items-center justify-between border-t border-line bg-surface px-3 text-xs text-t4">
        <span className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-success" />
          {status ?? meta.status}
        </span>
        <span>{meta.right}</span>
      </footer>
    </div>
  );
}
