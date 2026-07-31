"use client";

import type { Card } from "@/games/doudizhu/cards";
import { officeAmount, officeCategory, officeCategoryRed } from "@/games/doudizhu/office";
import { cn } from "@/lib/cn";

const FIELDS = ["记录", "类目", "金额", "状态"];

export default function OfficeHand({
  hand,
  selected,
  onToggle,
}: {
  hand: Card[];
  selected: Card[];
  onToggle: (c: Card) => void;
}) {
  return (
    <div className="w-full overflow-x-auto rounded-md border border-line-strong bg-white shadow-sm">
      <div className="flex min-w-max">
        <div className="sticky left-0 z-10 flex w-12 shrink-0 flex-col border-r border-line-strong bg-surface-2 text-[11px] text-t4">
          {FIELDS.map((f, i) => (
            <span
              key={f}
              className={cn("flex h-7 items-center px-2", i < FIELDS.length - 1 && "border-b border-line")}
            >
              {f}
            </span>
          ))}
        </div>
        {hand.map((c, i) => {
          const on = selected.includes(c);
          const red = officeCategoryRed(c);
          return (
            <button
              key={c}
              type="button"
              onClick={() => onToggle(c)}
              className={cn(
                "flex w-12 shrink-0 cursor-pointer flex-col border-r border-line font-mono transition-colors last:border-r-0",
                on ? "bg-brand-soft ring-1 ring-inset ring-brand" : "hover:bg-surface-2/70"
              )}
            >
              <span
                className={cn(
                  "flex h-7 items-center justify-center border-b border-line text-[10px]",
                  on ? "font-medium text-brand" : "text-t3"
                )}
              >
                R-{String(i + 1).padStart(2, "0")}
              </span>
              <span
                className={cn(
                  "flex h-7 items-center justify-center border-b border-line text-xs font-semibold",
                  red ? "text-danger" : "text-t2"
                )}
              >
                {officeCategory(c)}
              </span>
              <span className="flex h-7 items-center justify-center border-b border-line text-[10px] text-t1">
                {officeAmount(c)}
              </span>
              <span className={cn("flex h-7 items-center justify-center text-xs", on ? "font-bold text-brand" : "text-t4")}>
                {on ? "☑" : "☐"}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
