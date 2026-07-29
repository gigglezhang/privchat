"use client";

import { Coins, Crown, Spade } from "lucide-react";
import type { ClientState } from "@/games/doudizhu/protocol";
import { cn } from "@/lib/cn";
import Avatar from "@/components/Avatar";
import { profileUrl } from "@/lib/main-url";

export default function DdzFinished({
  state,
  me,
}: {
  state: ClientState;
  me: { userId: string; name: string };
}) {
  const settle = state.settle;
  const landlord = state.landlordSeat !== null ? state.seats[state.landlordSeat] : null;
  const landlordWin = state.winner === "landlord";

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 p-8">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-xl animate-fade-in-up">
        <div className="mb-5 text-center">
          <h1 className="flex items-center justify-center gap-2 text-2xl font-bold">
            <Spade className="h-6 w-6 text-brand-to" />
            {settle ? (landlordWin ? "地主获胜" : "农民获胜") : "本局已结束"}
          </h1>
          {settle && landlord && (
            <p className="mt-1 text-sm text-zinc-400">
              地主 {landlord.name} · 倍数 ×{settle.multiplier}
              {settle.bombs > 0 && ` · ${settle.bombs} 炸`}
              {settle.spring && " · 春天"}
            </p>
          )}
        </div>

        {settle ? (
          <ul className="mb-6 flex flex-col gap-2">
            {[...settle.applied]
              .sort((a, b) => b.delta - a.delta)
              .map((a) => {
                const seat = state.seats.find((s) => s?.userId === a.uid);
                const isLandlord = landlord?.userId === a.uid;
                return (
                  <li key={a.uid} className="flex items-center gap-3 rounded-xl bg-zinc-800/60 px-3 py-2">
                    {isLandlord ? (
                      <Crown className="h-4 w-4 shrink-0 text-amber-400" />
                    ) : (
                      <span className="w-4 shrink-0" />
                    )}
                    <Avatar name={seat?.name ?? "玩家"} avatarUrl={seat?.avatarUrl} size="sm" href={seat?.bot ? undefined : profileUrl(a.uid)} />
                    <span className="min-w-0 flex-1 truncate text-sm" title={seat?.name}>
                      {seat?.name ?? "玩家"}
                      {a.uid === me.userId && <span className="text-zinc-500">（你）</span>}
                    </span>
                    <span
                      className={cn(
                        "text-sm font-bold",
                        a.delta > 0 ? "text-emerald-400" : a.delta < 0 ? "text-red-400" : "text-zinc-500"
                      )}
                    >
                      {a.delta > 0 ? `+${a.delta}` : a.delta}
                    </span>
                    <span className="flex w-24 items-center justify-end gap-1 text-xs text-amber-400">
                      <Coins className="h-3 w-3" />
                      {a.balanceAfter}
                    </span>
                  </li>
                );
              })}
          </ul>
        ) : (
          <p className="mb-6 text-center text-sm text-zinc-400">牌局中途结束，未产生欢乐豆结算。</p>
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
