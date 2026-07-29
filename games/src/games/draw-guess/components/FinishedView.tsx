"use client";

import { Trophy } from "lucide-react";
import type { ClientState } from "@/games/draw-guess/protocol";
import { cn } from "@/lib/cn";
import Avatar from "@/components/Avatar";
import { profileUrl } from "@/lib/main-url";

const TITLE_STYLE: Record<string, string> = {
  painter: "bg-fuchsia-500/10 text-fuchsia-300",
  brain: "bg-sky-500/10 text-sky-300",
  abstract: "bg-amber-500/10 text-amber-300",
};

export default function FinishedView({
  state,
  me,
}: {
  state: ClientState;
  me: { userId: string; name: string };
}) {
  const sorted = [...state.players].sort((a, b) => b.score - a.score);
  const myRank = sorted.findIndex((p) => p.userId === me.userId);
  const titles = state.titles ?? [];

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 p-8">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-xl animate-fade-in-up">
        <div className="mb-5 text-center">
          <Trophy className="mx-auto mb-2 h-10 w-10 text-amber-400" />
          <h1 className="text-2xl font-bold">游戏结束</h1>
          {myRank === 0 && <p className="mt-1 text-sm text-amber-400">你是冠军！</p>}
        </div>

        {titles.length > 0 && (
          <div className="mb-5 flex flex-wrap items-center justify-center gap-2">
            {titles.map((t) => (
              <span
                key={t.key}
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-medium animate-fade-in-up",
                  TITLE_STYLE[t.key] ?? "bg-zinc-800 text-zinc-300"
                )}
              >
                {t.label} · {t.name}
                {t.userId === me.userId && "（你）"}
              </span>
            ))}
          </div>
        )}

        <ul className="mb-5 flex flex-col gap-2">
          {sorted.map((p, i) => (
            <li
              key={p.userId}
              className={cn(
                "flex items-center gap-3 rounded-xl px-3 py-2.5",
                i === 0 ? "bg-amber-500/10" : "bg-zinc-800/60"
              )}
            >
              <span
                className={cn(
                  "w-5 text-center text-sm font-bold",
                  i === 0 ? "text-amber-400" : "text-zinc-500"
                )}
              >
                {i + 1}
              </span>
              <Avatar name={p.name} avatarUrl={p.avatarUrl} size="sm" href={profileUrl(p.userId)} />
              <span className="min-w-0 flex-1 truncate text-sm" title={p.name}>
                {p.name}
                {p.userId === me.userId && <span className="text-zinc-500">（你）</span>}
              </span>
              <span className="text-sm font-semibold">{p.score} 分</span>
            </li>
          ))}
        </ul>

        {state.words.length > 0 && (
          <div className="mb-5 rounded-xl bg-zinc-800/60 p-3">
            <p className="mb-1 text-xs text-zinc-500">本局词语</p>
            <p className="text-sm text-zinc-300">{state.words.join("、")}</p>
          </div>
        )}

        <button
          onClick={() => window.close()}
          className="w-full rounded-xl bg-gradient-to-r from-brand-from to-brand-to py-3 font-medium text-white transition-opacity hover:opacity-90"
        >
          关闭页面
        </button>
      </div>
    </main>
  );
}
