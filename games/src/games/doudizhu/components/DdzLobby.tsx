"use client";

import { useEffect, useState } from "react";
import type { RefObject } from "react";
import { Bot, Crown, Loader2, Play, Spade, Users, Coins, HeartHandshake } from "lucide-react";
import type { Socket } from "socket.io-client";
import type { ClientState } from "@/games/doudizhu/protocol";
import { cn } from "@/lib/cn";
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
      <div className="w-full max-w-lg rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-xl animate-fade-in-up">
        <div className="mb-5 text-center">
          <h1 className="flex items-center justify-center gap-2 text-2xl font-bold">
            <Spade className="h-6 w-6 text-brand-to" />
            斗地主
          </h1>
          <p className="mt-1 text-sm text-zinc-400">三人抢地主，赢欢乐豆</p>
        </div>

        <div className="mb-5 flex items-center justify-center gap-4 text-sm">
          <span className="flex items-center gap-1.5 text-amber-400">
            <Coins className="h-4 w-4" />
            我的欢乐豆：{myBalance ?? "…"}
          </span>
          {reliefRemaining > 0 && (
            <button
              onClick={() => emit("ddz:relief", {})}
              disabled={busy}
              className="flex items-center gap-1 rounded-lg bg-amber-500/20 px-2.5 py-1 text-xs text-amber-300 transition-opacity hover:opacity-80 disabled:opacity-40"
            >
              <HeartHandshake className="h-3.5 w-3.5" />
              领取低保 +4000（今日剩 {reliefRemaining} 次）
            </button>
          )}
        </div>

        <div className="mb-4 grid grid-cols-3 gap-3">
          {state.seats.map((seat, i) => (
            <div
              key={i}
              className={cn(
                "flex min-h-28 flex-col items-center justify-center gap-1.5 rounded-xl border p-3",
                seat ? "border-zinc-700 bg-zinc-800/60" : "border-dashed border-zinc-700 bg-zinc-800/20"
              )}
            >
              {seat ? (
                <>
                  <div className="relative">
                    <Avatar name={seat.name} avatarUrl={seat.avatarUrl} size="md" href={seat.bot ? undefined : profileUrl(seat.userId)} />
                    <span
                      className={cn(
                        "absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-zinc-800",
                        seat.online ? "bg-emerald-500" : "bg-zinc-600"
                      )}
                    />
                  </div>
                  <span className="max-w-full truncate text-sm font-medium" title={seat.name}>
                    {seat.name}
                    {seat.userId === me.userId && <span className="text-zinc-500">（你）</span>}
                  </span>
                  {seat.bot && (
                    <span
                      className={cn(
                        "flex items-center gap-1 rounded-full px-2 py-0.5 text-xs",
                        seat.bot === "ai" ? "bg-brand-to/15 text-brand-to" : "bg-zinc-700/60 text-zinc-400"
                      )}
                    >
                      <Bot className="h-3 w-3" />
                      {seat.bot === "ai" ? "AI" : "简单"}
                    </span>
                  )}
                  <span className="text-xs text-amber-400">{seat.balance ?? "…"} 豆</span>
                  {seat.userId === state.starterId && <Crown className="h-4 w-4 text-amber-400" />}
                  {seat.userId === me.userId && (
                    <button
                      onClick={() => emit("ddz:leave-seat", {})}
                      disabled={busy}
                      className="mt-1 text-xs text-zinc-500 underline hover:text-zinc-300"
                    >
                      离开座位
                    </button>
                  )}
                  {isStarter && seat.bot && (
                    <button
                      onClick={() => emit("ddz:remove-bot", { seat: i })}
                      disabled={busy}
                      className="mt-1 text-xs text-zinc-500 underline hover:text-zinc-300"
                    >
                      移除
                    </button>
                  )}
                </>
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-1.5">
                  {mySeat === -1 ? (
                    <button
                      onClick={() => emit("ddz:take-seat", { seat: i })}
                      disabled={busy}
                      className="flex flex-col items-center gap-1 text-sm text-zinc-500 transition-colors hover:text-zinc-300 disabled:opacity-40"
                    >
                      <span className="text-xl">+</span>
                      入座
                    </button>
                  ) : (
                    !isStarter && <span className="text-sm text-zinc-600">空位</span>
                  )}
                  {isStarter && (
                    <>
                      <button
                        onClick={() => emit("ddz:add-bot", { seat: i, level: "simple" })}
                        disabled={busy}
                        className="rounded border border-zinc-700 px-2 py-0.5 text-xs text-zinc-400 transition-colors hover:bg-zinc-800 disabled:opacity-40"
                      >
                        +简单人机
                      </button>
                      <button
                        onClick={() => emit("ddz:add-bot", { seat: i, level: "ai" })}
                        disabled={busy || aiAvailable !== true}
                        title={aiAvailable === false ? "未配置 AI 模型，不可用" : undefined}
                        className="rounded border border-brand-to/50 px-2 py-0.5 text-xs text-brand-to transition-colors hover:bg-zinc-800 disabled:opacity-40"
                      >
                        +AI人机
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>

        {state.spectators.length > 0 && (
          <div className="mb-4 flex items-center gap-2 text-xs text-zinc-500">
            <Users className="h-3.5 w-3.5" />
            旁观：
            {state.spectators.map((s) => (
              <a
                key={s.userId}
                href={profileUrl(s.userId)}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1 rounded-full bg-zinc-800/60 py-0.5 pl-0.5 pr-2 transition-opacity hover:opacity-80"
                title={`查看 ${s.name} 的资料`}
              >
                <Avatar name={s.name} avatarUrl={s.avatarUrl} size="xs" className="h-4 w-4 text-[8px]" />
                {s.name}
              </a>
            ))}
          </div>
        )}

        <div className="mb-5 rounded-xl border border-zinc-800 bg-zinc-800/40 p-3 text-xs leading-relaxed text-zinc-400">
          <p className="mb-1 font-medium text-zinc-300">玩法规则</p>
          <p>· 底分 100 豆；抢地主 ×2，每颗炸弹 ×2，春天 ×2（封顶 64 倍）</p>
          <p>· 地主赢拿两家、输赔两家；输光以余额封顶</p>
          <p>· 余额不足 1000 每天可领 2 次 ×4000 低保；少于 100 豆无法入座</p>
          <p>· 叫/抢 15 秒、出牌 30 秒，超时自动托管</p>
        </div>

        {isStarter ? (
          <button
            onClick={() => emit("ddz:start", {})}
            disabled={busy || !canStart}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-brand-from to-brand-to py-3 font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Play className="h-5 w-5" />}
            {canStart ? "开始游戏" : `等待玩家入座（${seated}/3）…`}
          </button>
        ) : (
          <div className="rounded-xl bg-zinc-800/60 py-3 text-center text-sm text-zinc-400">
            {mySeat !== -1 ? "等待房主开始游戏…" : "点击空位入座，等待开局"}
          </div>
        )}
        {error && <p className="mt-3 text-center text-sm text-red-400">{error}</p>}
      </div>
    </main>
  );
}
