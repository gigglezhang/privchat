"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { RefObject } from "react";
import { Bot, Coins, Crown, Timer, Volume2, VolumeX } from "lucide-react";
import type { Socket } from "socket.io-client";
import type { Card } from "@/games/doudizhu/cards";
import { analyze, canBeat, HAND_TYPE_LABEL } from "@/games/doudizhu/cards";
import type { ClientState, ClientSeatInfo } from "@/games/doudizhu/protocol";
import { cn } from "@/lib/cn";
import { sound } from "@/lib/sound";
import Avatar from "@/components/Avatar";
import { profileUrl } from "@/lib/main-url";
import PlayingCard from "./PlayingCard";
import type { ActionEvent, ReactionItem } from "./DoudizhuClient";

const EMOJIS = ["👍", "😂", "😭", "🔥", "👏"];

function useNow(step = 500) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), step);
    return () => clearInterval(t);
  }, [step]);
  return now;
}

function SeatPanel({
  seat,
  label,
  isLandlord,
  active,
  remain,
  bidLabel,
  action,
}: {
  seat: ClientSeatInfo;
  label: string;
  isLandlord: boolean;
  active: boolean;
  remain: number | null;
  bidLabel: string | null;
  action: ClientState["lastActions"][number];
}) {
  return (
    <div
      className={cn(
        "flex w-40 flex-col items-center gap-1.5 rounded-xl border bg-zinc-900/90 p-2.5",
        active ? "border-brand-to shadow-[0_0_12px_rgba(217,70,239,0.4)]" : "border-zinc-800"
      )}
    >
      <div className="relative">
        <Avatar name={seat.name} avatarUrl={seat.avatarUrl} size="md" href={seat.bot ? undefined : profileUrl(seat.userId)} />
        <span
          className={cn(
            "absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-zinc-900",
            seat.online ? "bg-emerald-500" : "bg-zinc-600"
          )}
        />
      </div>
      <div className="flex items-center gap-1.5 text-sm">
        <span className="max-w-20 truncate font-medium" title={seat.name}>{seat.name}</span>
        {isLandlord && <Crown className="h-4 w-4 text-amber-400" />}
        {seat.bot ? (
          <Bot className={cn("h-3.5 w-3.5", seat.bot === "ai" ? "text-brand-to" : "text-zinc-400")} />
        ) : (
          seat.trustee && <Bot className="h-3.5 w-3.5 text-sky-400" />
        )}
      </div>
      <div className="text-xs text-zinc-400">{label}</div>
      <div className="flex items-center gap-2 text-xs">
        <span className="rounded bg-zinc-800 px-1.5 py-0.5">{seat.cardCount} 张</span>
        {seat.balance !== null && <span className="text-amber-400">{seat.balance} 豆</span>}
      </div>
      {active && remain !== null && (
        <div className={cn("flex items-center gap-1 text-xs", remain <= 5 ? "text-red-400" : "text-zinc-400")}>
          <Timer className="h-3 w-3" />
          {remain}s
        </div>
      )}
      {bidLabel && <div className="text-xs font-medium text-brand-to">{bidLabel}</div>}
      {action?.kind === "pass" && <div className="text-xs text-zinc-500">不出</div>}
    </div>
  );
}

function PlayedCards({ cards }: { cards: Card[] }) {
  return (
    <div key={cards.join()} className="flex items-center animate-zoom-in">
      {cards.map((c, i) => (
        <div key={`${c}-${i}`} className={cn(i > 0 && "-ml-5")}>
          <PlayingCard card={c} size="md" />
        </div>
      ))}
    </div>
  );
}

export default function DdzTable({
  state,
  me,
  socket,
  hand,
  lastAction,
  reactions,
}: {
  state: ClientState;
  me: { userId: string; name: string };
  socket: RefObject<Socket | null>;
  hand: Card[];
  lastAction: ActionEvent | null;
  reactions: ReactionItem[];
}) {
  const now = useNow();
  const [selected, setSelected] = useState<Card[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [muted, setMuted] = useState(false);
  const lastTickRef = useRef<number | null>(null);

  useEffect(() => setMuted(sound.isMuted()), []);

  const mySeat = state.seats.findIndex((s) => s?.userId === me.userId);
  const iSeated = mySeat !== -1;
  const anchor = iSeated ? mySeat : 0;
  const leftSeat = state.seats[(anchor + 2) % 3];
  const rightSeat = state.seats[(anchor + 1) % 3];
  const mySeatInfo = iSeated ? state.seats[mySeat] : null;
  const anchorSeatInfo = !iSeated ? state.seats[anchor] : null;
  const myTurn = state.status === "playing" && iSeated && state.turnSeat === mySeat;
  const myBidTurn = state.status === "bidding" && iSeated && state.bidSeat === mySeat;
  const isLandlord = iSeated && state.landlordSeat === mySeat;
  const freePlay = !state.lastHand || state.lastHand.seat === mySeat;

  const remainBid = state.status === "bidding" ? Math.max(0, Math.ceil((state.bidEndsAt - now) / 1000)) : null;
  const remainPlay = state.status === "playing" ? Math.max(0, Math.ceil((state.turnEndsAt - now) / 1000)) : null;

  const selectedHand = useMemo(() => (selected.length ? analyze(selected) : null), [selected]);
  const target = state.lastHand && state.lastHand.seat !== mySeat ? state.lastHand : null;
  const selectedTooSmall =
    selectedHand !== null && target !== null && !canBeat(selectedHand, { ...target, cards: target.cards });
  const canPlay = myTurn && selectedHand !== null && !selectedTooSmall;

  useEffect(() => {
    setSelected([]);
    setError(null);
  }, [state.turnSeat, state.status, state.bidSeat]);

  useEffect(() => {
    if (myTurn && remainPlay !== null && remainPlay <= 5 && remainPlay > 0) {
      if (lastTickRef.current !== remainPlay) {
        lastTickRef.current = remainPlay;
        sound.tick();
      }
    } else {
      lastTickRef.current = null;
    }
  }, [myTurn, remainPlay]);

  function toggleMute() {
    const v = !muted;
    setMuted(v);
    sound.setMuted(v);
  }

  useEffect(() => {
    if (lastAction?.kind === "play" && iSeated && lastAction.seat === mySeat) setSelected([]);
  }, [lastAction, iSeated, mySeat]);

  function emit(event: string, payload: unknown, onAck?: (ack: Record<string, unknown>) => void) {
    const s = socket.current;
    if (!s || busy) return;
    setBusy(true);
    setError(null);
    s.emit(event, payload, (ack: { error?: string } & Record<string, unknown>) => {
      setBusy(false);
      if (ack?.error) setError(ack.error);
      onAck?.(ack);
    });
  }

  function toggleCard(c: Card) {
    setSelected((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]));
  }

  function bidLabelFor(seatIdx: number): string | null {
    const a = state.bidActions[seatIdx];
    if (!a) return null;
    if (a === "call") return "叫地主";
    if (a === "grab") return "抢地主";
    return "不叫/不抢";
  }

  const myTrustee = mySeatInfo?.trustee ?? false;

  return (
    <main className="relative flex min-h-screen select-none flex-col overflow-hidden p-4">
      <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_center,rgba(139,92,246,0.12),transparent_60%)]" />

      <header className="mx-auto flex w-full max-w-3xl items-center justify-between rounded-xl border border-zinc-800 bg-zinc-900/80 px-4 py-2 text-sm">
        <div className="flex items-center gap-3">
          <span className="font-bold">斗地主</span>
          <span className="text-brand-to">倍数 ×{state.multiplier}</span>
        </div>
        <div className="flex items-center gap-3">
          {state.bottom && (
            <div className="flex items-center gap-1">
              <span className="text-xs text-zinc-500">底牌</span>
              {state.bottom.map((c, i) => (
                <div key={`${c}-${i}`} className={cn(i > 0 && "-ml-4")}>
                  <PlayingCard card={c} size="sm" />
                </div>
              ))}
            </div>
          )}
          <button
            onClick={toggleMute}
            className="text-zinc-400 transition-colors hover:text-zinc-200"
            title={muted ? "取消静音" : "静音"}
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <span className="flex items-center gap-1 text-amber-400">
            <Coins className="h-4 w-4" />
            {mySeatInfo?.balance ?? state.spectators.find((s) => s.userId === me.userId)?.balance ?? "…"}
          </span>
        </div>
      </header>

      <div className="relative mx-auto flex w-full max-w-3xl flex-1 items-center justify-between pt-6">
        <div className="pointer-events-none absolute left-1/2 top-1/2 -z-10 h-56 w-[30rem] max-w-full -translate-x-1/2 -translate-y-1/2 rounded-[50%] border border-zinc-800/50 bg-zinc-900/40" />
        <div className="flex flex-col items-center gap-2">
          {leftSeat && (
            <SeatPanel
              seat={leftSeat}
              label={iSeated ? "上家" : `座位${leftSeat.seat + 1}`}
              isLandlord={state.landlordSeat === leftSeat.seat}
              active={
                (state.status === "playing" && state.turnSeat === leftSeat.seat) ||
                (state.status === "bidding" && state.bidSeat === leftSeat.seat)
              }
              remain={
                state.status === "playing" && state.turnSeat === leftSeat.seat
                  ? remainPlay
                  : state.status === "bidding" && state.bidSeat === leftSeat.seat
                    ? remainBid
                    : null
              }
              bidLabel={state.status === "bidding" ? bidLabelFor(leftSeat.seat) : null}
              action={state.lastActions[leftSeat.seat]}
            />
          )}
          {leftSeat && state.lastActions[leftSeat.seat]?.kind === "play" && (
            <PlayedCards cards={(state.lastActions[leftSeat.seat] as { cards: Card[] }).cards} />
          )}
        </div>

        <div className="flex flex-col items-center gap-3 pt-2">
          {state.status === "bidding" && (            <div className="flex flex-col items-center gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/90 p-5 animate-zoom-in">
              <p className="text-sm text-zinc-400">
                {myBidTurn ? "轮到你了" : `等待 ${state.seats[state.bidSeat]?.name ?? "玩家"} 决策…`}
              </p>
              {myBidTurn && (
                <div className="flex gap-3">
                  {state.candidateSeat === null ? (
                    <button
                      onClick={() => emit("ddz:bid", { action: "call" })}
                      disabled={busy}
                      className="rounded-xl bg-gradient-to-r from-brand-from to-brand-to px-6 py-2.5 font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-40"
                    >
                      叫地主
                    </button>
                  ) : (
                    <button
                      onClick={() => emit("ddz:bid", { action: "grab" })}
                      disabled={busy}
                      className="rounded-xl bg-gradient-to-r from-brand-from to-brand-to px-6 py-2.5 font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-40"
                    >
                      抢地主
                    </button>
                  )}
                  <button
                    onClick={() => emit("ddz:bid", { action: "pass" })}
                    disabled={busy}
                    className="rounded-xl border border-zinc-700 px-6 py-2.5 text-zinc-300 transition-colors hover:bg-zinc-800 disabled:opacity-40"
                  >
                    {state.candidateSeat === null ? "不叫" : "不抢"}
                  </button>
                </div>
              )}
              {remainBid !== null && <p className="text-xs text-zinc-500">{remainBid}s</p>}
            </div>
          )}
          {state.status === "playing" && state.lastHand && (
            <div className="flex flex-col items-center gap-2">
              <p className="text-xs text-zinc-400">
                {state.seats[state.lastHand.seat]?.name} · {HAND_TYPE_LABEL[state.lastHand.type]}
              </p>
              <PlayedCards cards={state.lastHand.cards} />
            </div>
          )}
          {lastAction?.kind === "play" && (lastAction.type === "bomb" || lastAction.type === "rocket") && (
            <div key={`${lastAction.seat}-${lastAction.cards.join()}`} className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <span className="text-6xl animate-zoom-in">{lastAction.type === "rocket" ? "🚀" : "💣"}</span>
            </div>
          )}
        </div>

        <div className="flex flex-col items-center gap-2">
          {rightSeat && (
            <SeatPanel
              seat={rightSeat}
              label={iSeated ? "下家" : `座位${rightSeat.seat + 1}`}
              isLandlord={state.landlordSeat === rightSeat.seat}
              active={
                (state.status === "playing" && state.turnSeat === rightSeat.seat) ||
                (state.status === "bidding" && state.bidSeat === rightSeat.seat)
              }
              remain={
                state.status === "playing" && state.turnSeat === rightSeat.seat
                  ? remainPlay
                  : state.status === "bidding" && state.bidSeat === rightSeat.seat
                    ? remainBid
                    : null
              }
              bidLabel={state.status === "bidding" ? bidLabelFor(rightSeat.seat) : null}
              action={state.lastActions[rightSeat.seat]}
            />
          )}
          {rightSeat && state.lastActions[rightSeat.seat]?.kind === "play" && (
            <PlayedCards cards={(state.lastActions[rightSeat.seat] as { cards: Card[] }).cards} />
          )}
        </div>
      </div>

      <div className="mx-auto flex w-full max-w-3xl flex-col items-center gap-2 pb-2">
        {anchorSeatInfo && (
          <>
            {state.lastActions[anchor]?.kind === "play" && (
              <PlayedCards cards={(state.lastActions[anchor] as { cards: Card[] }).cards} />
            )}
            <SeatPanel
              seat={anchorSeatInfo}
              label={`座位${anchor + 1}`}
              isLandlord={state.landlordSeat === anchor}
              active={
                (state.status === "playing" && state.turnSeat === anchor) ||
                (state.status === "bidding" && state.bidSeat === anchor)
              }
              remain={
                state.status === "playing" && state.turnSeat === anchor
                  ? remainPlay
                  : state.status === "bidding" && state.bidSeat === anchor
                    ? remainBid
                    : null
              }
              bidLabel={state.status === "bidding" ? bidLabelFor(anchor) : null}
              action={state.lastActions[anchor]}
            />
          </>
        )}
        {iSeated && mySeatInfo && (
          <div
            className={cn(
              "flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition-shadow",
              myTurn
                ? "border-brand-to shadow-[0_0_14px_rgba(217,70,239,0.45)]"
                : "border-transparent"
            )}
          >
            <Avatar name={me.name} avatarUrl={mySeatInfo.avatarUrl} size="xs" href={profileUrl(me.userId)} />
            <span className="font-medium">
              {me.name}
              {isLandlord && <Crown className="ml-1 inline h-4 w-4 text-amber-400" />}
            </span>
            {state.status === "playing" && myTurn && remainPlay !== null && (
              <span
                className={cn(
                  "flex items-center gap-1 text-base font-bold",
                  remainPlay <= 5 ? "text-red-400" : "text-brand-to"
                )}
              >
                <Timer className="h-4 w-4" />
                {remainPlay}s
              </span>
            )}
            {myTrustee && <span className="flex items-center gap-1 text-xs text-sky-400"><Bot className="h-3.5 w-3.5" />托管中</span>}
          </div>
        )}

        {iSeated && state.lastActions[mySeat]?.kind === "play" && (
          <PlayedCards cards={(state.lastActions[mySeat] as { cards: Card[] }).cards} />
        )}
        {iSeated && state.lastActions[mySeat]?.kind === "pass" && state.status === "playing" && !myTurn && (
          <div className="text-xs text-zinc-500">不出</div>
        )}

        {state.status === "playing" && iSeated && (
          <div className="mb-5 flex h-5 items-center justify-center">
            {myTurn && selected.length === 0 && (
              <p className="text-sm font-medium text-brand-to animate-pulse">
                轮到你出牌{freePlay ? " · 任意出" : target ? ` · 压${HAND_TYPE_LABEL[target.type]}` : ""}
              </p>
            )}
            {selected.length > 0 && !selectedHand && <p className="text-xs text-red-400">牌型不合法</p>}
            {selectedHand && selectedTooSmall && (
              <p className="text-xs text-amber-400">{HAND_TYPE_LABEL[selectedHand.type]} · 压不过上家</p>
            )}
            {selectedHand && !selectedTooSmall && (
              <p className="text-xs text-emerald-400">{HAND_TYPE_LABEL[selectedHand.type]}</p>
            )}
          </div>
        )}

        {state.status === "playing" && iSeated && (
          <div className="flex min-h-24 items-end">
            {hand.map((c, i) => (
              <div key={c} className={cn(i > 0 && "-ml-7")}>
                <PlayingCard card={c} size="lg" raised={selected.includes(c)} onClick={() => toggleCard(c)} />
              </div>
            ))}
            {hand.length === 0 && <p className="text-sm text-zinc-500">等待发牌…</p>}
          </div>
        )}

        {state.status === "playing" && iSeated && (
          <div className="flex items-center gap-2.5">
            <button
              onClick={() =>
                emit("ddz:hint", {}, (ack) => {
                  const cards = ack.cards as Card[] | null;
                  if (cards) setSelected(cards);
                  else setError("没有能压过上家的牌");
                })
              }
              disabled={!myTurn || busy || freePlay}
              className="rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-300 transition-colors hover:bg-zinc-800 disabled:opacity-40"
            >
              提示
            </button>
            <button
              onClick={() => emit("ddz:pass", {})}
              disabled={!myTurn || busy || freePlay}
              className="rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-300 transition-colors hover:bg-zinc-800 disabled:opacity-40"
            >
              不出
            </button>
            <button
              onClick={() => emit("ddz:play", { cards: selected })}
              disabled={!canPlay || busy}
              className={cn(
                "rounded-lg bg-gradient-to-r from-brand-from to-brand-to px-8 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-40",
                myTurn && "shadow-[0_0_16px_rgba(217,70,239,0.55)]",
                canPlay && "animate-pulse"
              )}
            >
              出牌
            </button>
            <button
              onClick={() => emit("ddz:trustee", { on: !myTrustee })}
              disabled={busy}
              className={cn(
                "flex items-center gap-1 rounded-lg border px-3 py-2 text-sm transition-colors disabled:opacity-40",
                myTrustee ? "border-sky-600 bg-sky-600/20 text-sky-300" : "border-zinc-700 text-zinc-300 hover:bg-zinc-800"
              )}
            >
              <Bot className="h-4 w-4" />
              托管
            </button>
          </div>
        )}

        {error && <p className="text-xs text-red-400">{error}</p>}

        {!iSeated && (
          <p className="text-sm text-zinc-500">观战中{state.status === "playing" ? `，轮到 ${state.seats[state.turnSeat]?.name}` : ""}</p>
        )}

        <div className="mt-1 flex items-center gap-1.5">
          {EMOJIS.map((e) => (
            <button
              key={e}
              onClick={() => socket.current?.emit("ddz:react", { emoji: e })}
              className="rounded-lg bg-zinc-800/60 px-2 py-1 text-lg transition-transform hover:scale-110"
            >
              {e}
            </button>
          ))}
        </div>
      </div>

      {reactions.map((r) => (
        <div
          key={r.id}
          className="pointer-events-none absolute bottom-28 flex flex-col items-center animate-float-up"
          style={{ left: `${r.x}%` }}
        >
          <span className="text-3xl">{r.emoji}</span>
          <span className="text-xs text-zinc-400">{r.name}</span>
        </div>
      ))}
    </main>
  );
}
