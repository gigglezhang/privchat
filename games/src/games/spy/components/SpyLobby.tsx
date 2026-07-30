"use client";

import { useEffect, useState } from "react";
import type { RefObject } from "react";
import { Bot, Crown, Eye, Loader2, Play, Users } from "lucide-react";
import type { Socket } from "socket.io-client";
import type { ClientState } from "@/games/spy/protocol";
import { cn } from "@/lib/cn";
import Avatar from "@/components/Avatar";
import { profileUrl } from "@/lib/main-url";

const MIN_PLAYERS = 4;

export default function SpyLobby({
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

  const canStart = seated >= MIN_PLAYERS && state.seats.filter(Boolean).every((s) => s!.online);

  useEffect(() => {
    fetch("/games/api/config")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { spyAiBot?: boolean } | null) => setAiAvailable(d?.spyAiBot === true))
      .catch(() => setAiAvailable(false));
  }, []);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 p-8">
      <div className="w-full max-w-2xl rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-xl animate-fade-in-up">
        <div className="mb-5 text-center">
          <h1 className="flex items-center justify-center gap-2 text-2xl font-bold">
            <Eye className="h-6 w-6 text-brand-to" />
            谁是卧底
          </h1>
          <p className="mt-1 text-sm text-zinc-400">描述你的词，找出卧底</p>
        </div>

        <div className="mb-4 grid grid-cols-5 gap-3">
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
                    <span className="flex items-center gap-1 rounded-full bg-brand-to/15 px-2 py-0.5 text-xs text-brand-to">
                      <Bot className="h-3 w-3" />
                      AI
                    </span>
                  )}
                  {seat.userId === state.starterId && <Crown className="h-4 w-4 text-amber-400" />}
                  {seat.userId === me.userId && (
                    <button
                      onClick={() => emit("spy:leave-seat", {})}
                      disabled={busy}
                      className="mt-1 text-xs text-zinc-500 underline hover:text-zinc-300"
                    >
                      离开座位
                    </button>
                  )}
                  {isStarter && seat.bot && (
                    <button
                      onClick={() => emit("spy:remove-bot", { seat: i })}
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
                      onClick={() => emit("spy:take-seat", { seat: i })}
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
                    <button
                      onClick={() => emit("spy:add-bot", { seat: i, level: "ai" })}
                      disabled={busy || aiAvailable !== true}
                      title={aiAvailable === false ? "未配置 AI 模型，不可用" : undefined}
                      className="rounded border border-brand-to/50 px-2 py-0.5 text-xs text-brand-to transition-colors hover:bg-zinc-800 disabled:opacity-40"
                    >
                      +AI人机
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>

        {state.spectators.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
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

        <div className="mb-4 rounded-xl border border-zinc-800 bg-zinc-800/40 p-3">
          <p className="mb-2 text-xs font-medium text-zinc-300">房间配置</p>
          {isStarter ? (
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5">
                {[1, 2].map((n) => (
                  <button
                    key={n}
                    onClick={() => emit("spy:config", { config: { undercoverCount: n, hasBlank: state.config.hasBlank } })}
                    disabled={busy}
                    className={cn(
                      "rounded-lg px-3 py-1 text-xs transition-colors disabled:opacity-40",
                      state.config.undercoverCount === n
                        ? "bg-gradient-to-r from-brand-from to-brand-to text-white"
                        : "bg-zinc-800 text-zinc-400 hover:text-zinc-200"
                    )}
                  >
                    {n} 卧底
                  </button>
                ))}
              </div>
              <button
                onClick={() => emit("spy:config", { config: { undercoverCount: state.config.undercoverCount, hasBlank: !state.config.hasBlank } })}
                disabled={busy}
                className={cn(
                  "rounded-lg px-3 py-1 text-xs transition-colors disabled:opacity-40",
                  state.config.hasBlank
                    ? "bg-gradient-to-r from-brand-from to-brand-to text-white"
                    : "bg-zinc-800 text-zinc-400 hover:text-zinc-200"
                )}
              >
                {state.config.hasBlank ? "含白板" : "无白板"}
              </button>
            </div>
          ) : (
            <p className="text-xs text-zinc-400">
              {state.config.undercoverCount} 卧底 · {state.config.hasBlank ? "含白板" : "无白板"}
            </p>
          )}
        </div>

        <div className="mb-5 rounded-xl border border-zinc-800 bg-zinc-800/40 p-3 text-xs leading-relaxed text-zinc-400">
          <p className="mb-1 font-medium text-zinc-300">玩法规则</p>
          <p>· 每人一个词：平民词相同，卧底词与之相近</p>
          <p>· 轮流描述自己的词，但不能直接说出原词</p>
          <p>· 每轮描述结束后投票，得票最多者出局</p>
          <p>· 卧底全部出局则平民胜；卧底人数追平平民则卧底胜</p>
          <p>· 白板没有词，靠听描述猜词；被投出时若猜中平民词则白板单独获胜</p>
        </div>

        {isStarter ? (
          <button
            onClick={() => emit("spy:start", {})}
            disabled={busy || !canStart}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-brand-from to-brand-to py-3 font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Play className="h-5 w-5" />}
            {canStart ? "开始游戏" : `等待玩家入座（${seated}/10）…`}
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
