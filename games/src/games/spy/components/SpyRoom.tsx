"use client";

import { useEffect, useState } from "react";
import type { RefObject } from "react";
import { Bot, Eye, Loader2, SendHorizontal, Skull } from "lucide-react";
import type { Socket } from "socket.io-client";
import type { ClientState, SpyRole } from "@/games/spy/protocol";
import type { ReactionItem } from "./SpyClient";
import { cn } from "@/lib/cn";
import Avatar from "@/components/Avatar";
import { profileUrl } from "@/lib/main-url";

const ROLE_LABEL: Record<SpyRole, string> = {
  civilian: "平民",
  undercover: "卧底",
  blank: "白板",
};

const PHASE_LABEL: Record<string, string> = {
  describe: "发言中",
  vote: "投票中",
  reveal: "揭示",
  guess: "猜词",
};

function useCountdown(target: number | null | undefined): number {
  const [remain, setRemain] = useState(0);
  useEffect(() => {
    if (!target) {
      setRemain(0);
      return;
    }
    const update = () => setRemain(Math.max(0, Math.ceil((target - Date.now()) / 1000)));
    update();
    const t = setInterval(update, 250);
    return () => clearInterval(t);
  }, [target]);
  return remain;
}

export default function SpyRoom({
  state,
  me,
  socket,
  myWord,
  reactions,
}: {
  state: ClientState;
  me: { userId: string; name: string };
  socket: RefObject<Socket | null>;
  myWord: string | null | undefined;
  reactions: ReactionItem[];
}) {
  const [text, setText] = useState("");
  const [guess, setGuess] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [myVote, setMyVote] = useState<number | null>(null);

  const remain = useCountdown(state.phaseEndsAt);
  const mySeat = state.seats.findIndex((s) => s?.userId === me.userId);
  const meSeatInfo = mySeat >= 0 ? state.seats[mySeat] : null;
  const myAlive = !!meSeatInfo?.alive;
  const myTurn = state.phase === "describe" && state.turnSeat === mySeat && myAlive;
  const canVote = state.phase === "vote" && myAlive && mySeat >= 0 && state.votes[mySeat] === undefined;
  const iVoted = mySeat >= 0 && state.votes[mySeat] !== undefined;

  const seated = state.seats.filter(Boolean);
  const aliveCount = seated.filter((s) => s!.alive).length;
  const votedCount = Object.values(state.votes).filter((v) => v !== undefined).length;
  const roundHistory = state.history.filter((h) => h.round === state.round);

  const voteCounts: Record<number, number> = {};
  for (const v of Object.values(state.votes)) {
    if (typeof v === "number" && v >= 0) voteCounts[v] = (voteCounts[v] ?? 0) + 1;
  }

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

  function submitDescribe() {
    const value = text.trim();
    if (!value) return;
    emit("spy:describe", { text: value }, (ack) => {
      if (!ack?.error) setText("");
    });
  }

  function castVote(target: number) {
    emit("spy:vote", { target }, (ack) => {
      if (!ack?.error) setMyVote(target);
    });
  }

  function submitGuess() {
    const value = guess.trim();
    if (!value) return;
    emit("spy:guess", { word: value }, (ack) => {
      if (!ack?.error) setGuess("");
    });
  }

  const eliminated = state.eliminatedSeat !== null ? state.seats[state.eliminatedSeat] : null;
  const isGuessing = state.phase === "guess" && state.pendingGuessSeat === mySeat && mySeat >= 0;
  const guesser = state.phase === "guess" && state.pendingGuessSeat !== null ? state.seats[state.pendingGuessSeat] : null;

  return (
    <main className="relative flex h-screen flex-col items-center gap-4 overflow-hidden p-4 md:p-6">
      <div className="flex min-h-0 w-full max-w-2xl flex-1 flex-col rounded-2xl border border-zinc-800 bg-zinc-900 p-4 shadow-xl animate-fade-in-up md:p-6">
        <header className="mb-4 flex shrink-0 items-center justify-between gap-3">
          <h1 className="flex items-center gap-2 text-lg font-bold">
            <Eye className="h-5 w-5 text-brand-to" />
            谁是卧底
          </h1>
          <div className="flex items-center gap-3 text-sm">
            <span className="text-zinc-400">第 {state.round} 轮</span>
            <span className="rounded-lg bg-zinc-800 px-2 py-0.5 text-zinc-300">
              {state.phase ? PHASE_LABEL[state.phase] ?? state.phase : "准备中"}
            </span>
            <span className={cn("font-medium tabular-nums", remain <= 10 ? "text-red-400" : "text-zinc-300")}>
              {remain}s
            </span>
          </div>
        </header>

        <div className="mb-4 shrink-0 rounded-xl border border-brand-to/30 bg-gradient-to-r from-brand-from/10 to-brand-to/10 p-3 text-center">
          {myWord === undefined ? (
            <p className="text-sm text-zinc-500">…</p>
          ) : myWord === null ? (
            <p className="text-sm text-amber-300">你是白板（没有词，靠听描述猜）</p>
          ) : (
            <p className="text-sm text-zinc-300">
              你的词：<span className="text-lg font-bold text-brand-to">{myWord}</span>
            </p>
          )}
        </div>

        {mySeat >= 0 && (
          <div className="mb-4 flex shrink-0 justify-end">
            <button
              onClick={() => emit("spy:trustee", { on: !meSeatInfo?.trustee })}
              disabled={busy}
              className={cn(
                "flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs transition-opacity hover:opacity-80 disabled:opacity-40",
                meSeatInfo?.trustee ? "bg-amber-500/20 text-amber-300" : "bg-zinc-800 text-zinc-400"
              )}
              title={meSeatInfo?.trustee ? "点击取消托管" : "点击交给 AI 代玩"}
            >
              <Bot className="h-3.5 w-3.5" />
              {meSeatInfo?.trustee ? "托管中" : "托管"}
            </button>
          </div>
        )}

        <div className="mb-4 grid shrink-0 grid-cols-5 gap-2">
          {state.seats.map((seat, i) => {
            if (!seat) return <div key={i} className="min-h-20 rounded-xl border border-dashed border-zinc-800 bg-zinc-800/10" />;
            const isTurn = state.phase === "describe" && state.turnSeat === i;
            const isEliminated = state.eliminatedSeat === i;
            const votable = canVote && seat.alive && i !== mySeat;
            const gotVotes = voteCounts[i] ?? 0;
            return (
              <button
                key={i}
                onClick={() => votable && castVote(i)}
                disabled={!votable}
                className={cn(
                  "relative flex min-h-20 flex-col items-center justify-center gap-1 rounded-xl border p-2 transition-colors",
                  seat.alive ? "border-zinc-700 bg-zinc-800/50" : "border-zinc-800 bg-zinc-900/40 opacity-60",
                  isTurn && "border-brand-to ring-1 ring-brand-to",
                  votable && "cursor-pointer hover:border-brand-to hover:bg-zinc-800",
                  state.phase === "vote" && myVote === i && "border-brand-to ring-1 ring-brand-to",
                  isEliminated && state.phase === "reveal" && "border-red-500/60"
                )}
              >
                <div className="relative">
                  <Avatar name={seat.name} avatarUrl={seat.avatarUrl} size="sm" href={seat.bot ? undefined : profileUrl(seat.userId)} />
                  <span
                    className={cn(
                      "absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border border-zinc-800",
                      seat.online ? "bg-emerald-500" : "bg-zinc-600"
                    )}
                  />
                </div>
                <span className="max-w-full truncate text-xs text-zinc-300" title={seat.name}>
                  {seat.name}
                  {seat.userId === me.userId && <span className="text-zinc-600">（你）</span>}
                </span>
                {!seat.alive && (
                  <span className="flex items-center gap-0.5 text-[10px] text-zinc-500">
                    <Skull className="h-3 w-3" />
                    出局
                  </span>
                )}
                {seat.role && (state.phase === "reveal" || state.status === "finished") && (
                  <span
                    className={cn(
                      "rounded-full px-1.5 text-[10px]",
                      seat.role === "undercover" ? "bg-red-500/15 text-red-300" : "bg-emerald-500/15 text-emerald-300"
                    )}
                  >
                    {ROLE_LABEL[seat.role]}
                  </span>
                )}
                {state.phase === "reveal" && gotVotes > 0 && (
                  <span className="absolute right-1 top-1 rounded-full bg-zinc-950/80 px-1.5 text-[10px] text-zinc-300">
                    {gotVotes} 票
                  </span>
                )}
                {state.phase === "vote" && state.votes[i] !== undefined && (
                  <span className="absolute left-1 top-1 text-[10px] text-emerald-400">已投</span>
                )}
              </button>
            );
          })}
        </div>

        {state.phase === "vote" && (
          <p className="mb-3 shrink-0 text-center text-xs text-zinc-500">
            {canVote ? "点击头像投票（不能投自己）" : iVoted ? "已投票，等待其他玩家…" : "等待投票…"}
            {" "}· {votedCount}/{aliveCount} 已投
          </p>
        )}

        {state.phase === "reveal" && (
          <div className="mb-3 shrink-0 rounded-xl border border-zinc-800 bg-zinc-800/40 p-3 text-center animate-fade-in-up">
            {eliminated ? (
              <p className="text-sm text-zinc-300">
                <span className="font-medium text-red-300">{eliminated.name}</span> 被投出，
                身份是{" "}
                <span className={cn("font-bold", eliminated.role === "undercover" ? "text-red-400" : "text-emerald-400")}>
                  {eliminated.role ? ROLE_LABEL[eliminated.role] : "未知"}
                </span>
              </p>
            ) : (
              <p className="text-sm text-zinc-400">本轮平票，无人出局</p>
            )}
          </div>
        )}

        {state.phase === "guess" && (
          <div className="mb-3 shrink-0 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 animate-fade-in-up">
            {isGuessing ? (
              <div>
                <p className="mb-2 text-center text-sm text-amber-200">你被投出了！猜中平民词即可翻盘获胜</p>
                <div className="flex items-center gap-2">
                  <input
                    value={guess}
                    onChange={(e) => setGuess(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.nativeEvent.isComposing) submitGuess();
                    }}
                    placeholder="猜出平民词…"
                    maxLength={8}
                    className="min-w-0 flex-1 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm outline-none transition-colors placeholder:text-zinc-600 focus:border-brand-to"
                  />
                  <button
                    onClick={submitGuess}
                    disabled={busy || !guess.trim()}
                    className="rounded-xl bg-gradient-to-r from-brand-from to-brand-to p-2 text-white transition-opacity hover:opacity-90 disabled:opacity-40"
                    title="提交"
                  >
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <SendHorizontal className="h-4 w-4" />}
                  </button>
                </div>
                {error && <p className="mt-1.5 text-xs text-red-400">{error}</p>}
              </div>
            ) : (
              <p className="text-center text-sm text-amber-200">
                白板 {guesser?.name ?? "玩家"} 正在猜词… <span className="tabular-nums">{remain}s</span>
              </p>
            )}
          </div>
        )}

        <div className="flex min-h-0 flex-1 flex-col rounded-xl border border-zinc-800 bg-zinc-950/40 p-3">
          <p className="mb-2 shrink-0 text-xs text-zinc-500">本轮发言</p>
          <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto">
            {roundHistory.length === 0 && <p className="py-2 text-center text-xs text-zinc-600">还没有人发言</p>}
            {roundHistory.map((h, idx) => {
              const speaker = state.seats[h.seat];
              return (
                <p key={idx} className="text-sm">
                  <span className="text-zinc-500">{speaker?.name ?? `座位${h.seat}`}：</span>
                  <span className={cn(h.text ? "text-zinc-300" : "italic text-zinc-600")}>{h.text || "（跳过）"}</span>
                </p>
              );
            })}
          </div>
        </div>

        {myTurn ? (
          <div className="mt-3 shrink-0">
            <div className="flex items-center gap-2">
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) submitDescribe();
                }}
                placeholder="描述你的词（不能直接说出原词）…"
                maxLength={100}
                className="min-w-0 flex-1 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm outline-none transition-colors placeholder:text-zinc-600 focus:border-brand-to"
              />
              <button
                onClick={submitDescribe}
                disabled={busy || !text.trim()}
                className="rounded-xl bg-gradient-to-r from-brand-from to-brand-to p-2 text-white transition-opacity hover:opacity-90 disabled:opacity-40"
                title="发送"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <SendHorizontal className="h-4 w-4" />}
              </button>
            </div>
            {error && <p className="mt-1.5 text-xs text-red-400">{error}</p>}
          </div>
        ) : (
          state.phase === "describe" && (
            <p className="mt-3 shrink-0 text-center text-xs text-zinc-500">
              等待 {state.seats[state.turnSeat]?.name ?? "玩家"} 发言…
            </p>
          )
        )}
      </div>

      {reactions.map((r) => (
        <span
          key={r.id}
          className="pointer-events-none fixed bottom-24 z-50 animate-fade-in-up text-2xl"
          style={{ left: `${r.x}%` }}
        >
          {r.emoji}
        </span>
      ))}
    </main>
  );
}
