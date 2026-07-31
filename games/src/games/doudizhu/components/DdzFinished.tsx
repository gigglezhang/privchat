"use client";

import { Coins, Crown, FileSpreadsheet, Spade } from "lucide-react";
import { ddzFinTerms } from "@/games/doudizhu/office";
import type { ClientState } from "@/games/doudizhu/protocol";
import { cn } from "@/lib/cn";
import { useTheme } from "@/lib/useTheme";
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
  const office = useTheme() === "office";
  const ft = ddzFinTerms(office);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 p-8">
      <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-xl animate-fade-in-up">
        <div className="mb-5 text-center">
          <h1 className="flex items-center justify-center gap-2 text-2xl font-bold">
            {office ? <FileSpreadsheet className="h-6 w-6 text-brand" /> : <Spade className="h-6 w-6 text-brand" />}
            {settle ? (office ? ft.settled : landlordWin ? ft.landlordWin : ft.farmerWin) : ft.ended}
          </h1>
          {settle && landlord && (
            <p className="mt-1 text-sm text-t3">
              {ft.summary(landlord.name, settle.multiplier)}
              {settle.bombs > 0 && ` · ${ft.bombs(settle.bombs)}`}
              {settle.spring && ` · ${ft.spring}`}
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
                  <li key={a.uid} className="flex items-center gap-3 rounded-xl bg-surface-2/60 px-3 py-2">
                    {isLandlord ? (
                      office ? (
                        <span className="shrink-0 rounded bg-brand-soft px-1 py-0.5 text-[10px] font-medium text-brand">
                          {ft.landlordBadge}
                        </span>
                      ) : (
                        <Crown className="h-4 w-4 shrink-0 text-gold" />
                      )
                    ) : (
                      <span className="w-4 shrink-0" />
                    )}
                    <Avatar name={seat?.name ?? "玩家"} avatarUrl={seat?.avatarUrl} size="sm" href={seat?.bot ? undefined : profileUrl(a.uid)} />
                    <span className="min-w-0 flex-1 truncate text-sm" title={seat?.name}>
                      {seat?.name ?? "玩家"}
                      {a.uid === me.userId && <span className="text-t4">（你）</span>}
                    </span>
                    <span
                      className={cn(
                        "text-sm font-bold",
                        a.delta > 0 ? "text-success" : a.delta < 0 ? "text-danger" : "text-t4"
                      )}
                    >
                      {a.delta > 0 ? `+${a.delta}` : a.delta}
                    </span>
                    <span className="flex w-24 items-center justify-end gap-1 text-xs text-gold">
                      <Coins className="h-3 w-3" />
                      {a.balanceAfter}
                    </span>
                  </li>
                );
              })}
          </ul>
        ) : (
          <p className="mb-6 text-center text-sm text-t3">{ft.aborted}</p>
        )}

        <button
          onClick={() => window.close()}
          className="w-full rounded-xl bg-gradient-to-r from-brand-from to-brand-to py-3 font-medium text-white transition-opacity hover:opacity-90"
        >
          {ft.back}
        </button>
      </div>
    </main>
  );
}
