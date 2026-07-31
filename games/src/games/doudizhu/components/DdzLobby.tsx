"use client";

import { useEffect, useState } from "react";
import type { RefObject } from "react";
import { Bot, Crown, FileSpreadsheet, Loader2, Play, Spade, Users, Coins, HeartHandshake } from "lucide-react";
import type { Socket } from "socket.io-client";
import { ddzLobbyTerms } from "@/games/doudizhu/office";
import type { ClientState } from "@/games/doudizhu/protocol";
import { cn } from "@/lib/cn";
import { useTheme } from "@/lib/useTheme";
import Avatar from "@/components/Avatar";
import { profileUrl } from "@/lib/main-url";

export default function DdzLobby({
  state,
  me,
  socket,
}: {
  state: ClientState;
  me: { userId: string; name: string };
  socket: RefObject<Socket | null>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aiAvailable, setAiAvailable] = useState<boolean | null>(null);
  const isStarter = state.starterId === me.userId;
  const mySeat = state.seats.findIndex((s) => s?.userId === me.userId);
  const seated = state.seats.filter(Boolean).length;
  const myBalance =
    state.seats.find((s) => s?.userId === me.userId)?.balance ??
    state.spectators.find((s) => s.userId === me.userId)?.balance ??
    null;
  const reliefRemaining = state.relief[me.userId] ?? 0;
  const office = useTheme() === "office";
  const lt = ddzLobbyTerms(office);

  function emit(event: string, payload: unknown, onAck?: (ack: { error?: string }) => void) {
    const s = socket.current;
    if (!s || busy) return;
    setBusy(true);
    setError(null);
    s.emit(event, payload, (ack: { error?: string }) => {
      setBusy(false);
      if (ack?.error) setError(ack.error);
      onAck?.(ack);
    });
  }

  const canStart = seated === 3 && state.seats.every((s) => s!.online);

  useEffect(() => {
    fetch("/games/api/config")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { aiBot?: boolean } | null) => setAiAvailable(d?.aiBot === true))
      .catch(() => setAiAvailable(false));
  }, []);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 p-8">
      <div className="w-full max-w-lg rounded-2xl border border-line bg-surface p-6 shadow-xl animate-fade-in-up">
        <div className="mb-5 text-center">
          <h1 className="flex items-center justify-center gap-2 text-2xl font-bold">
            {office ? <FileSpreadsheet className="h-6 w-6 text-brand" /> : <Spade className="h-6 w-6 text-brand" />}
            {lt.title}
          </h1>
          <p className="mt-1 text-sm text-t3">{lt.subtitle}</p>
        </div>

        <div className="mb-5 flex items-center justify-center gap-4 text-sm">
          <span className="flex items-center gap-1.5 text-gold">
            <Coins className="h-4 w-4" />
            {lt.myBeans}：{myBalance ?? "…"}
          </span>
          {reliefRemaining > 0 && (
            <button
              onClick={() => emit("ddz:relief", {})}
              disabled={busy}
              className="flex items-center gap-1 rounded-lg bg-gold/15 px-2.5 py-1 text-xs text-gold transition-opacity hover:opacity-80 disabled:opacity-40"
            >
              <HeartHandshake className="h-3.5 w-3.5" />
              {lt.relief(reliefRemaining)}
            </button>
          )}
        </div>

        <div className="mb-4 grid grid-cols-3 gap-3">
          {state.seats.map((seat, i) => (
            <div
              key={i}
              className={cn(
                "flex min-h-28 flex-col items-center justify-center gap-1.5 rounded-xl border p-3",
                seat ? "border-line-strong bg-surface-2/60" : "border-dashed border-line-strong bg-surface-2/20"
              )}
            >
              {seat ? (
                <>
                  <div className="relative">
                    <Avatar name={seat.name} avatarUrl={seat.avatarUrl} size="md" href={seat.bot ? undefined : profileUrl(seat.userId)} />
                    <span
                      className={cn(
                        "absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-surface",
                        seat.online ? "bg-success" : "bg-line-strong"
                      )}
                    />
                  </div>
                  <span className="max-w-full truncate text-sm font-medium" title={seat.name}>
                    {seat.name}
                    {seat.userId === me.userId && <span className="text-t4">{lt.you}</span>}
                  </span>
                  {seat.bot && (
                    <span
                      className={cn(
                        "flex items-center gap-1 rounded-full px-2 py-0.5 text-xs",
                        seat.bot === "ai" ? "bg-brand-soft text-brand" : "bg-surface-3/60 text-t3"
                      )}
                    >
                      <Bot className="h-3 w-3" />
                      {seat.bot === "ai" ? lt.botAi : lt.botSimple}
                    </span>
                  )}
                  <span className="text-xs text-gold">{seat.balance !== null ? lt.beans(seat.balance) : "…"}</span>
                  {seat.userId === state.starterId &&
                    (office ? (
                      <span className="rounded bg-brand-soft px-1.5 py-0.5 text-[10px] font-medium text-brand">{lt.starterBadge}</span>
                    ) : (
                      <Crown className="h-4 w-4 text-gold" />
                    ))}
                  {seat.userId === me.userId && (
                    <button
                      onClick={() => emit("ddz:leave-seat", {})}
                      disabled={busy}
                      className="mt-1 text-xs text-t4 underline hover:text-t2"
                    >
                      {lt.leaveSeat}
                    </button>
                  )}
                  {isStarter && seat.bot && (
                    <button
                      onClick={() => emit("ddz:remove-bot", { seat: i })}
                      disabled={busy}
                      className="mt-1 text-xs text-t4 underline hover:text-t2"
                    >
                      {lt.remove}
                    </button>
                  )}
                </>
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-1.5">
                  {mySeat === -1 ? (
                    <button
                      onClick={() => emit("ddz:take-seat", { seat: i })}
                      disabled={busy}
                      className="flex flex-col items-center gap-1 text-sm text-t4 transition-colors hover:text-t2 disabled:opacity-40"
                    >
                      <span className="text-xl">+</span>
                      {lt.takeSeat}
                    </button>
                  ) : (
                    !isStarter && <span className="text-sm text-t4/70">{lt.emptySeat}</span>
                  )}
                  {isStarter && (
                    <>
                      <button
                        onClick={() => emit("ddz:add-bot", { seat: i, level: "simple" })}
                        disabled={busy}
                        className="rounded border border-line-strong px-2 py-0.5 text-xs text-t3 transition-colors hover:bg-surface-2 disabled:opacity-40"
                      >
                        {lt.addSimple}
                      </button>
                      <button
                        onClick={() => emit("ddz:add-bot", { seat: i, level: "ai" })}
                        disabled={busy || aiAvailable !== true}
                        title={aiAvailable === false ? "未配置 AI 模型，不可用" : undefined}
                        className="rounded border border-brand/50 px-2 py-0.5 text-xs text-brand transition-colors hover:bg-surface-2 disabled:opacity-40"
                      >
                        {lt.addAi}
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>

        {state.spectators.length > 0 && (
          <div className="mb-4 flex items-center gap-2 text-xs text-t4">
            <Users className="h-3.5 w-3.5" />
            {lt.spectators}
            {state.spectators.map((s) => (
              <a
                key={s.userId}
                href={profileUrl(s.userId)}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1 rounded-full bg-surface-2/60 py-0.5 pl-0.5 pr-2 transition-opacity hover:opacity-80"
                title={`查看 ${s.name} 的资料`}
              >
                <Avatar name={s.name} avatarUrl={s.avatarUrl} size="xs" className="h-4 w-4 text-[8px]" />
                {s.name}
              </a>
            ))}
          </div>
        )}

        <div className="mb-5 rounded-xl border border-line bg-surface-2/40 p-3 text-xs leading-relaxed text-t3">
          <p className="mb-1 font-medium text-t2">{lt.rulesTitle}</p>
          {lt.rules.map((r) => (
            <p key={r}>{r}</p>
          ))}
        </div>

        {isStarter ? (
          <button
            onClick={() => emit("ddz:start", {})}
            disabled={busy || !canStart}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-brand-from to-brand-to py-3 font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Play className="h-5 w-5" />}
            {canStart ? lt.start : lt.waitingJoin(seated)}
          </button>
        ) : (
          <div className="rounded-xl bg-surface-2/60 py-3 text-center text-sm text-t3">
            {mySeat !== -1 ? lt.waitingHost : lt.waitingSeat}
          </div>
        )}
        {error && <p className="mt-3 text-center text-sm text-danger">{error}</p>}
      </div>
    </main>
  );
}
