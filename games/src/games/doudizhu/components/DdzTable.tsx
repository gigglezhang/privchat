"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { RefObject } from "react";
import { Bot, Coins, Crown, Timer, Volume2, VolumeX } from "lucide-react";
import type { Socket } from "socket.io-client";
import type { Card } from "@/games/doudizhu/cards";
import { analyze, canBeat } from "@/games/doudizhu/cards";
import { ddzTerms, handTypeLabel } from "@/games/doudizhu/office";
import type { DdzTerms } from "@/games/doudizhu/office";
import type { ClientState, ClientSeatInfo } from "@/games/doudizhu/protocol";
import { cn } from "@/lib/cn";
import { sound } from "@/lib/sound";
import { useTheme } from "@/lib/useTheme";
import Avatar from "@/components/Avatar";
import { profileUrl } from "@/lib/main-url";
import PlayingCard from "./PlayingCard";
import OfficeHand from "./OfficeHand";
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
  office,
  t,
}: {
  seat: ClientSeatInfo;
  label: string;
  isLandlord: boolean;
  active: boolean;
  remain: number | null;
  bidLabel: string | null;
  action: ClientState["lastActions"][number];
  office: boolean;
  t: DdzTerms;
}) {
  return (
    <div
      className={cn(
        "flex w-40 flex-col items-center gap-1.5 rounded-xl border bg-surface/90 p-2.5",
        active ? "border-brand shadow-glow" : "border-line"
      )}
    >
      <div className="relative">
        <Avatar name={seat.name} avatarUrl={seat.avatarUrl} size="md" href={seat.bot ? undefined : profileUrl(seat.userId)} />
        <span
          className={cn(
            "absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-surface",
            seat.online ? "bg-success" : "bg-line-strong"
          )}
        />
      </div>
      <div className="flex items-center gap-1.5 text-sm">
        <span className="max-w-20 truncate font-medium" title={seat.name}>{seat.name}</span>
        {isLandlord &&
          (office ? (
            <span className="rounded bg-brand-soft px-1 py-0.5 text-[10px] font-medium text-brand">{t.landlordBadge}</span>
          ) : (
            <Crown className="h-4 w-4 text-gold" />
          ))}
        {seat.bot ? (
          <Bot className={cn("h-3.5 w-3.5", seat.bot === "ai" ? "text-brand" : "text-t3")} />
        ) : (
          seat.trustee && <Bot className="h-3.5 w-3.5 text-info" />
        )}
      </div>
      <div className="text-xs text-t3">{label}</div>
      <div className="flex items-center gap-2 text-xs">
        <span className="rounded bg-surface-2 px-1.5 py-0.5">{t.cards(seat.cardCount)}</span>
        {seat.balance !== null && <span className="text-gold">{t.beans(seat.balance)}</span>}
      </div>
      {active && remain !== null && (
        <div className={cn("flex items-center gap-1 text-xs", remain <= 5 ? "text-danger" : "text-t3")}>
          <Timer className="h-3 w-3" />
          {remain}s
        </div>
      )}
      {bidLabel && <div className="text-xs font-medium text-brand">{bidLabel}</div>}
      {action?.kind === "pass" && <div className="text-xs text-t4">{t.passDone}</div>}
    </div>
  );
}

function PlayedCards({ cards, office }: { cards: Card[]; office: boolean }) {
  return (
    <div key={cards.join()} className={cn("flex items-center animate-zoom-in", office && "gap-1")}>
      {cards.map((c, i) => (
        <div key={`${c}-${i}`} className={cn(!office && i > 0 && "-ml-5")}>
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
  const office = useTheme() === "office";
  const t = ddzTerms(office);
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
  }, [state.status, state.bidSeat]);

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
    if (a === "call") return t.bidCallDone;
    if (a === "grab") return t.bidGrabDone;
    return t.bidPassDone;
  }

  const myTrustee = mySeatInfo?.trustee ?? false;

  return (
    <main className="relative flex min-h-screen select-none flex-col overflow-hidden p-4">
      <div
        className={cn(
          "pointer-events-none absolute inset-0 -z-10",
          office ? "office-grid" : "bg-[radial-gradient(ellipse_at_center,rgba(139,92,246,0.12),transparent_60%)]"
        )}
      />

      <header className="mx-auto flex w-full max-w-3xl items-center justify-between rounded-xl border border-line bg-surface/90 px-4 py-2 text-sm">
        <div className="flex items-center gap-3">
          <span className="font-bold">{t.title}</span>
          <span className="text-brand">{t.multiplier} ×{state.multiplier}</span>
        </div>
        <div className="flex items-center gap-3">
          {state.bottom && (
            <div className="flex items-center gap-1">
              <span className="text-xs text-t4">{t.bottom}</span>
              {state.bottom.map((c, i) => (
                <div key={`${c}-${i}`} className={cn(!office && i > 0 && "-ml-4")}>
                  <PlayingCard card={c} size="sm" />
                </div>
              ))}
            </div>
          )}
          <button
            onClick={toggleMute}
            className="text-t3 transition-colors hover:text-t1"
            title={muted ? "取消静音" : "静音"}
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <span className="flex items-center gap-1 text-gold">
            <Coins className="h-4 w-4" />
            {mySeatInfo?.balance ?? state.spectators.find((s) => s.userId === me.userId)?.balance ?? "…"}
          </span>
        </div>
      </header>

      <div className="relative mx-auto flex w-full max-w-3xl flex-1 items-center justify-between pt-6">
        <div className="pointer-events-none absolute left-1/2 top-1/2 -z-10 h-56 w-[30rem] max-w-full -translate-x-1/2 -translate-y-1/2 rounded-[50%] border border-line/60 bg-surface/40" />
        <div className="flex flex-col items-center gap-2">
          {leftSeat && (
            <SeatPanel
              seat={leftSeat}
              label={iSeated ? t.seatPrev : t.seatN(leftSeat.seat + 1)}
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
              office={office}
              t={t}
            />
          )}
          {leftSeat && state.lastActions[leftSeat.seat]?.kind === "play" && (
            <PlayedCards cards={(state.lastActions[leftSeat.seat] as { cards: Card[] }).cards} office={office} />
          )}
        </div>

        <div className="flex flex-col items-center gap-3 pt-2">
          {state.status === "bidding" && (            <div className="flex flex-col items-center gap-3 rounded-2xl border border-line bg-surface/95 p-5 animate-zoom-in">
              <p className="text-sm text-t3">
                {myBidTurn ? t.waitingYou : t.waitingOther(state.seats[state.bidSeat]?.name ?? "…")}
              </p>
              {myBidTurn && (
                <div className="flex gap-3">
                  {state.candidateSeat === null ? (
                    <button
                      onClick={() => emit("ddz:bid", { action: "call" })}
                      disabled={busy}
                      className="rounded-xl bg-gradient-to-r from-brand-from to-brand-to px-6 py-2.5 font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-40"
                    >
                      {t.call}
                    </button>
                  ) : (
                    <button
                      onClick={() => emit("ddz:bid", { action: "grab" })}
                      disabled={busy}
                      className="rounded-xl bg-gradient-to-r from-brand-from to-brand-to px-6 py-2.5 font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-40"
                    >
                      {t.grab}
                    </button>
                  )}
                  <button
                    onClick={() => emit("ddz:bid", { action: "pass" })}
                    disabled={busy}
                    className="rounded-xl border border-line-strong px-6 py-2.5 text-t2 transition-colors hover:bg-surface-2 disabled:opacity-40"
                  >
                    {state.candidateSeat === null ? t.callPass : t.grabPass}
                  </button>
                </div>
              )}
              {remainBid !== null && <p className="text-xs text-t4">{remainBid}s</p>}
            </div>
          )}
          {state.status === "playing" && state.lastHand && (
            <div className="flex flex-col items-center gap-2">
              <p className="text-xs text-t3">
                {state.seats[state.lastHand.seat]?.name} · {handTypeLabel(state.lastHand.type, office)}
              </p>
              <PlayedCards cards={state.lastHand.cards} office={office} />
            </div>
          )}
          {lastAction?.kind === "play" && (lastAction.type === "bomb" || lastAction.type === "rocket") && (
            <div key={`${lastAction.seat}-${lastAction.cards.join()}`} className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <span className="flex flex-col items-center gap-1 animate-zoom-in">
                <span className="text-6xl">{lastAction.type === "rocket" ? t.effectRocket : t.effectBomb}</span>
                {(lastAction.type === "rocket" ? t.effectRocketLabel : t.effectBombLabel) && (
                  <span className="rounded-lg bg-surface/90 px-3 py-1 text-sm font-medium text-t2 shadow">
                    {lastAction.type === "rocket" ? t.effectRocketLabel : t.effectBombLabel}
                  </span>
                )}
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-col items-center gap-2">
          {rightSeat && (
            <SeatPanel
              seat={rightSeat}
              label={iSeated ? t.seatNext : t.seatN(rightSeat.seat + 1)}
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
              office={office}
              t={t}
            />
          )}
          {rightSeat && state.lastActions[rightSeat.seat]?.kind === "play" && (
            <PlayedCards cards={(state.lastActions[rightSeat.seat] as { cards: Card[] }).cards} office={office} />
          )}
        </div>
      </div>

      <div className={cn("mx-auto flex w-full flex-col items-center gap-2 pb-2", office ? "max-w-4xl" : "max-w-3xl")}>
        {anchorSeatInfo && (
          <>
            {state.lastActions[anchor]?.kind === "play" && (
              <PlayedCards cards={(state.lastActions[anchor] as { cards: Card[] }).cards} office={office} />
            )}
            <SeatPanel
              seat={anchorSeatInfo}
              label={t.seatN(anchor + 1)}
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
              office={office}
              t={t}
            />
          </>
        )}
        {iSeated && mySeatInfo && (
          <div
            className={cn(
              "flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition-shadow",
              myTurn
                ? "border-brand shadow-glow"
                : "border-transparent"
            )}
          >
            <Avatar name={me.name} avatarUrl={mySeatInfo.avatarUrl} size="xs" href={profileUrl(me.userId)} />
            <span className="font-medium">
              {me.name}
              {isLandlord &&
                (office ? (
                  <span className="ml-1 inline-block rounded bg-brand-soft px-1 py-0.5 align-middle text-[10px] font-medium text-brand">
                    {t.landlordBadge}
                  </span>
                ) : (
                  <Crown className="ml-1 inline h-4 w-4 text-gold" />
                ))}
            </span>
            {state.status === "playing" && myTurn && remainPlay !== null && (
              <span
                className={cn(
                  "flex items-center gap-1 text-base font-bold",
                  remainPlay <= 5 ? "text-danger" : "text-brand"
                )}
              >
                <Timer className="h-4 w-4" />
                {remainPlay}s
              </span>
            )}
            {myTrustee && <span className="flex items-center gap-1 text-xs text-info"><Bot className="h-3.5 w-3.5" />{t.trusteeOn}</span>}
          </div>
        )}

        {iSeated && state.lastActions[mySeat]?.kind === "play" && (
          <PlayedCards cards={(state.lastActions[mySeat] as { cards: Card[] }).cards} office={office} />
        )}
        {iSeated && state.lastActions[mySeat]?.kind === "pass" && state.status === "playing" && !myTurn && (
          <div className="text-xs text-t4">{t.passDone}</div>
        )}

        {state.status === "playing" && iSeated && (
          <div className="mb-5 flex h-5 items-center justify-center">
            {myTurn && selected.length === 0 && (
              <p className="text-sm font-medium text-brand animate-pulse">
                {freePlay ? t.myTurnFree : target ? t.myTurnBeat(handTypeLabel(target.type, office)) : t.myTurnFree}
              </p>
            )}
            {selected.length > 0 && !selectedHand && <p className="text-xs text-danger">{t.invalidHand}</p>}
            {selectedHand && selectedTooSmall && (
              <p className="text-xs text-gold">{t.tooSmall(handTypeLabel(selectedHand.type, office))}</p>
            )}
            {selectedHand && !selectedTooSmall && (
              <p className="text-xs text-success">{handTypeLabel(selectedHand.type, office)}</p>
            )}
          </div>
        )}

        {state.status === "playing" && iSeated && office && (
          <div className="mb-4 w-full">
            {hand.length > 0 ? (
              <OfficeHand hand={hand} selected={selected} onToggle={toggleCard} />
            ) : (
              <p className="text-center text-sm text-t4">{t.waitingDeal}</p>
            )}
          </div>
        )}

        {state.status === "playing" && iSeated && !office && (
          <div className="flex min-h-24 items-end">
            {hand.map((c, i) => (
              <div key={c} className={cn(i > 0 && "-ml-7")}>
                <PlayingCard card={c} size="lg" raised={selected.includes(c)} onClick={() => toggleCard(c)} />
              </div>
            ))}
            {hand.length === 0 && <p className="text-sm text-t4">{t.waitingDeal}</p>}
          </div>
        )}

        {state.status === "playing" && iSeated && (
          <div className="flex items-center gap-2.5">
            <button
              onClick={() =>
                emit("ddz:hint", {}, (ack) => {
                  const cards = ack.cards as Card[] | null;
                  if (cards) setSelected(cards);
                  else setError(t.noBeatHint);
                })
              }
              disabled={!myTurn || busy || freePlay}
              className="rounded-lg border border-line-strong px-4 py-2 text-sm text-t2 transition-colors hover:bg-surface-2 disabled:opacity-40"
            >
              {t.hint}
            </button>
            <button
              onClick={() => emit("ddz:pass", {})}
              disabled={!myTurn || busy || freePlay}
              className="rounded-lg border border-line-strong px-4 py-2 text-sm text-t2 transition-colors hover:bg-surface-2 disabled:opacity-40"
            >
              {t.pass}
            </button>
            <button
              onClick={() => emit("ddz:play", { cards: selected })}
              disabled={!canPlay || busy}
              className={cn(
                "rounded-lg bg-gradient-to-r from-brand-from to-brand-to px-8 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-40",
                myTurn && "shadow-glow-lg",
                canPlay && "animate-pulse"
              )}
            >
              {t.play}
            </button>
            <button
              onClick={() => emit("ddz:trustee", { on: !myTrustee })}
              disabled={busy}
              className={cn(
                "flex items-center gap-1 rounded-lg border px-3 py-2 text-sm transition-colors disabled:opacity-40",
                myTrustee ? "border-info bg-info/15 text-info" : "border-line-strong text-t2 hover:bg-surface-2"
              )}
            >
              <Bot className="h-4 w-4" />
              {t.trustee}
            </button>
          </div>
        )}

        {error && <p className="text-xs text-danger">{error}</p>}

        {!iSeated && (
          <p className="text-sm text-t4">
            {state.status === "playing" ? t.spectatingTurn(state.seats[state.turnSeat]?.name ?? "…") : t.spectating}
          </p>
        )}

        <div className="mt-1 flex items-center gap-1.5">
          {EMOJIS.map((e) => (
            <button
              key={e}
              onClick={() => socket.current?.emit("ddz:react", { emoji: e })}
              className="rounded-lg bg-surface-2/60 px-2 py-1 text-lg transition-transform hover:scale-110"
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
          <span className="text-xs text-t3">{r.name}</span>
        </div>
      ))}
    </main>
  );
}
