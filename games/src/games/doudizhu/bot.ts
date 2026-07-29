import type { Card } from "./cards";
import { autoPlay, rankOf } from "./cards";
import type { BidAction, DdzState } from "./protocol";
import { playerAtSeat } from "./protocol";
import { decideBidAI, decidePlayAI } from "./ai-bot";

function bidStrength(hand: Card[]): number {
  const counts = new Map<number, number>();
  for (const c of hand) {
    const r = rankOf(c);
    counts.set(r, (counts.get(r) ?? 0) + 1);
  }
  let score = 0;
  for (const [r, n] of counts) {
    if (n === 4) score += 4;
    if (r === 17) score += 2.5;
    else if (r === 16) score += 1.5;
    else if (r === 15) score += 1;
  }
  if (counts.has(16) && counts.has(17)) score += 6;
  return score;
}

export function decideBidSimple(state: DdzState, seat: number): BidAction {
  const uid = playerAtSeat(state, seat)?.userId;
  const hand = uid ? state.hands[uid] ?? [] : [];
  const s = bidStrength(hand);
  if (state.candidateSeat === null) return s >= 3 ? "call" : "pass";
  return s >= 5.5 ? "grab" : "pass";
}

export function decidePlaySimple(state: DdzState, seat: number): Card[] | null {
  const uid = playerAtSeat(state, seat)?.userId;
  const hand = uid ? state.hands[uid] ?? [] : [];
  const free = !state.lastHand || state.lastHand.seat === seat;
  return autoPlay(hand, free ? null : state.lastHand);
}

export async function decideBid(state: DdzState, seat: number): Promise<BidAction> {
  const p = playerAtSeat(state, seat);
  if (p?.bot === "ai") return decideBidAI(state, seat, () => decideBidSimple(state, seat));
  return decideBidSimple(state, seat);
}

export async function decidePlay(state: DdzState, seat: number): Promise<Card[] | null> {
  const p = playerAtSeat(state, seat);
  if (p?.bot === "ai") return decidePlayAI(state, seat, () => decidePlaySimple(state, seat));
  return decidePlaySimple(state, seat);
}
