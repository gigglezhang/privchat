"use client";

import { useState } from "react";
import { Gamepad2, Loader2, Trophy } from "lucide-react";
import type { GameCardContent } from "@/lib/types";
import { cn } from "@/lib/utils";

function parseCard(content: string): GameCardContent | null {
  try {
    const data = JSON.parse(content) as GameCardContent;
    if (typeof data !== "object" || !data || typeof data.gameId !== "string") return null;
    return data;
  } catch {
    return null;
  }
}

export default function GameCard({ content }: { content: string }) {
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const card = parseCard(content);

  if (!card) return <span className="text-sm opacity-70">[你画我猜]</span>;

  const active = card.status === "waiting" || card.status === "playing";

  async function join() {
    if (joining || !card) return;
    setJoining(true);
    setError(null);
    try {
      const res = await fetch(`/api/games/session/${card.gameId}/ticket`, { method: "POST" });
      const data = (await res.json().catch(() => null)) as { url?: string; error?: string } | null;
      if (!res.ok || !data?.url) {
        setError(data?.error === "forbidden" ? "无权加入" : (data?.error ?? "加入失败"));
        return;
      }
      window.open(data.url, "_blank", "noopener");
    } catch {
      setError("加入失败");
    } finally {
      setJoining(false);
    }
  }

  const sortedScores = card.scores ? [...card.scores].sort((a, b) => b.score - a.score) : null;

  return (
    <div className="flex w-64 flex-col gap-2 text-left">
      <div className="flex items-center gap-2">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white">
          <Gamepad2 className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <div className="text-sm font-medium">你画我猜</div>
          <div className="truncate text-xs opacity-70">{card.starterName} 发起</div>
        </div>
      </div>

      {card.status === "waiting" && (
        <div className="text-xs opacity-70">等待玩家加入…</div>
      )}
      {card.status === "playing" && (
        <div className="flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
          </span>
          游戏进行中
        </div>
      )}
      {card.status === "cancelled" && <div className="text-xs opacity-70">游戏已取消</div>}

      {card.status === "finished" && (
        <div className="flex flex-col gap-1.5">
          {card.answer && (
            <div className="text-xs opacity-70">
              最终答案：<span className="font-medium opacity-100">{card.answer}</span>
            </div>
          )}
          {sortedScores && sortedScores.length > 0 && (
            <div className="flex flex-col gap-1">
              {sortedScores.slice(0, 3).map((s, i) => (
                <div key={s.userId} className="flex items-center gap-1.5 text-xs">
                  {i === 0 ? (
                    <Trophy className="h-3.5 w-3.5 text-amber-500" />
                  ) : (
                    <span className="w-3.5 text-center opacity-50">{i + 1}</span>
                  )}
                  <span className="min-w-0 flex-1 truncate">{s.name}</span>
                  <span className="font-medium">{s.score} 分</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {active && (
        <button
          onClick={join}
          disabled={joining}
          className={cn(
            "mt-1 flex items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-500 to-fuchsia-500 px-3 py-1.5 text-sm font-medium text-white",
            "transition-opacity hover:opacity-90 disabled:opacity-60"
          )}
        >
          {joining && <Loader2 className="h-4 w-4 animate-spin" />}
          {card.status === "waiting" ? "加入游戏" : "观战/加入"}
        </button>
      )}
      {error && <div className="text-xs text-red-500">{error}</div>}
    </div>
  );
}
