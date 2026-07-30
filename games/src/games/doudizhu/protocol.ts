import type { Card, Hand, HandTypeName } from "./cards";

export type BidAction = "call" | "grab" | "pass";

export type BotLevel = "simple" | "ai";

export const BOT_UID_PREFIX = "bot:";

export function isBotUid(uid: string): boolean {
  return uid.startsWith(BOT_UID_PREFIX);
}

export type SeatAction =
  | { kind: "play"; cards: Card[]; type: HandTypeName }
  | { kind: "pass" }
  | null;

export type DdzPlayer = {
  userId: string;
  name: string;
  avatarUrl: string | null;
  online: boolean;
  seat: number | null; // 0-2 座位; null = 旁观
  bot?: BotLevel;
};

export type SettleInfo = {
  applied: { uid: string; delta: number; balanceAfter: number }[];
  multiplier: number;
  bombs: number;
  spring: boolean;
  landlordWin: boolean;
};

export type DdzState = {
  gameId: string;
  conversationId: string;
  starterId: string;
  status: "lobby" | "bidding" | "playing" | "finished";
  players: DdzPlayer[];
  balances: Record<string, number>; // 入座时快照
  reliefRemaining: Record<string, number>;
  // 牌局
  hands: Record<string, Card[]>; // server only, key=userId
  bottom: Card[];
  landlordSeat: number | null;
  multiplier: number;
  bombs: number;
  playedHands: Record<string, number>; // userId -> 出过的手数(春天判定)
  // 叫地主
  bidSeat: number; // 当前叫/抢的座位
  bidActions: Record<number, BidAction>; // seat -> action
  candidateSeat: number | null; // 当前地主候选
  bidFinalSeat: number | null; // 非 null = 该座位正在进行最后一抢(第一轮有人叫且被抢后)
  bidEndsAt: number;
  // 出牌
  turnSeat: number;
  lastHand: (Hand & { seat: number }) | null;
  passCount: number;
  turnEndsAt: number;
  lastActions: Record<number, SeatAction>;
  history: { seat: number; action: "play" | "pass"; cards?: Card[]; type?: HandTypeName }[];
  trustee: Record<string, boolean>;
  redealCount: number;
  settle: SettleInfo | null;
  winner: "landlord" | "farmers" | null;
  reportedPlaying: boolean;
  updatedAt: number;
};

export type ClientSeatInfo = {
  seat: number;
  userId: string;
  name: string;
  avatarUrl: string | null;
  online: boolean;
  cardCount: number;
  balance: number | null;
  trustee: boolean;
  bot?: BotLevel;
};

export type ClientState = {
  gameId: string;
  conversationId: string;
  starterId: string;
  status: DdzState["status"];
  seats: (ClientSeatInfo | null)[]; // 按座位号
  spectators: { userId: string; name: string; avatarUrl: string | null; online: boolean; balance: number | null }[];
  relief: Record<string, number>; // uid -> 今日剩余低保次数
  bottom: Card[] | null; // 地主确定后全员可见
  landlordSeat: number | null;
  multiplier: number;
  bidSeat: number;
  bidActions: Record<number, BidAction>;
  candidateSeat: number | null;
  bidEndsAt: number;
  turnSeat: number;
  lastHand: { seat: number; cards: Card[]; type: HandTypeName; main: number; len: number } | null;
  turnEndsAt: number;
  lastActions: Record<number, SeatAction>;
  settle: SettleInfo | null;
  winner: DdzState["winner"];
};

export function seatOf(state: DdzState, uid: string): number | null {
  return state.players.find((p) => p.userId === uid)?.seat ?? null;
}

export function seatedPlayers(state: DdzState): DdzPlayer[] {
  return state.players.filter((p) => p.seat !== null).sort((a, b) => a.seat! - b.seat!);
}

export function playerAtSeat(state: DdzState, seat: number): DdzPlayer | undefined {
  return state.players.find((p) => p.seat === seat);
}

export function sanitize(state: DdzState): ClientState {
  const seats: (ClientSeatInfo | null)[] = [null, null, null];
  const spectators: ClientState["spectators"] = [];
  for (const p of state.players) {
    if (p.seat === null) {
      spectators.push({ userId: p.userId, name: p.name, avatarUrl: p.avatarUrl, online: p.online, balance: state.balances[p.userId] ?? null });
      continue;
    }
    seats[p.seat] = {
      seat: p.seat,
      userId: p.userId,
      name: p.name,
      avatarUrl: p.avatarUrl,
      online: p.online,
      cardCount: state.hands[p.userId]?.length ?? 0,
      balance: state.balances[p.userId] ?? null,
      trustee: !!state.trustee[p.userId],
      ...(p.bot ? { bot: p.bot } : {}),
    };
  }
  const revealed = state.landlordSeat !== null || state.status === "finished";
  return {
    gameId: state.gameId,
    conversationId: state.conversationId,
    starterId: state.starterId,
    status: state.status,
    seats,
    spectators,
    relief: state.reliefRemaining,
    bottom: revealed ? state.bottom : null,
    landlordSeat: state.landlordSeat,
    multiplier: state.multiplier,
    bidSeat: state.bidSeat,
    bidActions: state.bidActions,
    candidateSeat: state.candidateSeat,
    bidEndsAt: state.bidEndsAt,
    turnSeat: state.turnSeat,
    lastHand: state.lastHand
      ? { seat: state.lastHand.seat, cards: state.lastHand.cards, type: state.lastHand.type, main: state.lastHand.main, len: state.lastHand.len }
      : null,
    turnEndsAt: state.turnEndsAt,
    lastActions: state.lastActions,
    settle: state.settle,
    winner: state.winner,
  };
}
