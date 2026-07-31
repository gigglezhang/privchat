"use client";

import type { Card } from "@/games/doudizhu/cards";
import { isRed, rankLabel, suitLabel } from "@/games/doudizhu/card-view";
import { officeAmount, officeCategory, officeCategoryRed } from "@/games/doudizhu/office";
import { cn } from "@/lib/cn";
import { useTheme } from "@/lib/useTheme";

export default function PlayingCard({
  card,
  size = "md",
  raised = false,
  selected = false,
  onClick,
}: {
  card: Card;
  size?: "sm" | "md" | "lg";
  raised?: boolean;
  selected?: boolean;
  onClick?: () => void;
}) {
  const red = isRed(card);
  const joker = card === "XJ" || card === "BJ";
  const office = useTheme() === "office";

  if (office) {
    const cellCls =
      size === "sm"
        ? "h-6 px-1.5 text-[9px]"
        : size === "lg"
          ? "h-11 px-2.5 text-xs"
          : "h-8 px-2 text-[10px]";
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={!onClick}
        className={cn(
          "flex shrink-0 items-center gap-0.5 rounded-[3px] border border-line-strong bg-white font-mono leading-none transition-transform",
          cellCls,
          raised && "-translate-y-2",
          selected && "border-brand bg-brand-soft ring-1 ring-brand",
          onClick && "cursor-pointer",
          onClick && !raised && "hover:-translate-y-0.5",
          !onClick && "cursor-default"
        )}
      >
        <span className={cn("font-bold", officeCategoryRed(card) ? "text-danger" : "text-t3")}>
          {officeCategory(card)}
        </span>
        <span className="text-t1">·</span>
        <span className="text-t1">{officeAmount(card)}</span>
      </button>
    );
  }

  const sizeCls =
    size === "sm"
      ? "h-12 w-9 text-xs rounded-md"
      : size === "lg"
        ? "h-24 w-[4.25rem] text-xl rounded-lg"
        : "h-16 w-12 text-sm rounded-lg";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className={cn(
        "relative flex shrink-0 flex-col items-center justify-between bg-white font-bold shadow-md transition-transform",
        sizeCls,
        red ? "text-red-600" : "text-zinc-900",
        raised && "-translate-y-4",
        selected && "ring-2 ring-brand",
        onClick && "cursor-pointer",
        onClick && !raised && "hover:-translate-y-1",
        !onClick && "cursor-default"
      )}
    >
      {joker ? (
        <span className={cn("flex h-full flex-col items-center justify-center leading-tight", size === "sm" && "text-[10px]")}>
          {[...rankLabel(card)].map((ch, i) => (
            <span key={i}>{ch}</span>
          ))}
        </span>
      ) : (
        <>
          <span className="self-start pl-1 pt-0.5 leading-none">{rankLabel(card)}</span>
          <span className={cn("leading-none", size === "sm" ? "text-sm" : size === "lg" ? "text-2xl" : "text-lg")}>
            {suitLabel(card)}
          </span>
          <span className="self-end pb-0.5 pr-1 leading-none">{suitLabel(card)}</span>
        </>
      )}
    </button>
  );
}
