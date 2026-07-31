"use client";

import { Eye, Trophy } from "lucide-react";
import type { ClientState, SpyRole } from "@/games/spy/protocol";
import { cn } from "@/lib/cn";
import { useTheme } from "@/lib/useTheme";
import Avatar from "@/components/Avatar";
import { profileUrl } from "@/lib/main-url";

const ROLE_LABEL: Record<SpyRole, string> = {
  civilian: "平民",
  undercover: "卧底",
  blank: "白板",
};

export default function SpyFinished({
  state,
  me,
}: {
  state: ClientState;
  me: { userId: string; name: string };
}) {
  const winner = state.winner;
  const scores = [...(state.settle?.scores ?? [])].sort((a, b) => b.score - a.score);
  const office = useTheme() === "office";

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 p-8">
      <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-xl animate-fade-in-up">
        <div className="mb-5 text-center">
          <Trophy className="mx-auto mb-2 h-10 w-10 text-gold" />
          <h1 className="flex items-center justify-center gap-2 text-2xl font-bold">
            <Eye className="h-6 w-6 text-brand" />
            {office
              ? "会议总结"
              : winner === "civilian"
                ? "平民胜利"
                : winner === "undercover"
                  ? "卧底胜利"
                  : winner === "blank"
                    ? "白板胜利"
                    : "本局已结束"}
          </h1>
          {state.answer && <p className="mt-2 text-sm text-t3">{state.answer}</p>}
        </div>

        {scores.length > 0 && (
          <ul className="mb-5 flex flex-col gap-2">
            {scores.map((p, i) => (
              <li
                key={p.uid}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-3 py-2.5",
                  i === 0 ? "bg-gold/10" : "bg-surface-2/60"
                )}
              >
                <span className={cn("w-5 text-center text-sm font-bold", i === 0 ? "text-gold" : "text-t4")}>
                  {i + 1}
                </span>
                <Avatar name={p.name} avatarUrl={p.avatarUrl} size="sm" href={profileUrl(p.uid)} />
                <span className="min-w-0 flex-1 truncate text-sm" title={p.name}>
                  {p.name}
                  {p.uid === me.userId && <span className="text-t4">（你）</span>}
                </span>
                {p.role && (
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-xs",
                      p.role === "undercover" ? "bg-danger/10 text-danger" : "bg-success/10 text-success"
                    )}
                  >
                    {ROLE_LABEL[p.role]}
                  </span>
                )}
                <span className="text-sm font-semibold">{p.score} 分</span>
              </li>
            ))}
          </ul>
        )}

        <button
          onClick={() => window.close()}
          className="w-full rounded-xl bg-gradient-to-r from-brand-from to-brand-to py-3 font-medium text-white transition-opacity hover:opacity-90"
        >
          返回聊天
        </button>
      </div>
    </main>
  );
}
