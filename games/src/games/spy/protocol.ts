export type SpyRole = "civilian" | "undercover" | "blank";

export type SpyStatus = "lobby" | "playing" | "finished";

export type SpyPhase = "describe" | "vote" | "reveal" | "guess";

export type BotLevel = "ai";

export const BOT_UID_PREFIX = "bot:";

export const MAX_SEATS = 10;

export function isBotUid(uid: string): boolean {
  return uid.startsWith(BOT_UID_PREFIX);
}

export type SpyPlayer = {
  userId: string;
  name: string;
  avatarUrl: string | null;
  online: boolean;
  seat: number | null; // 0-9 座位; null = 旁观
  bot?: BotLevel;
  role: SpyRole | null;
  alive: boolean;
  score: number;
};

export type SpyConfig = {
  undercoverCount: number;
  hasBlank: boolean;
};

export type SpyWords = {
  civilian: string;
  undercover: string;
};

export type SpyState = {
  gameId: string;
  conversationId: string;
  starterId: string;
  status: SpyStatus;
  config: SpyConfig;
  players: SpyPlayer[];
  words: SpyWords | null; // server only
  round: number;
  phase: SpyPhase | null;
  turnSeat: number;
  describes: Record<number, string>;
  votes: Record<number, number | null>;
  phaseEndsAt: number;
  eliminatedSeat: number | null;
  pendingGuessSeat: number | null;
  tieStreak: number;
  trustee: Record<string, boolean>;
  history: { round: number; seat: number; text: string }[];
  winner: SpyRole | null;
  settle: {
    winner: SpyRole;
    scores: { uid: string; name: string; avatarUrl: string | null; role: SpyRole | null; score: number }[];
  } | null;
  reportedPlaying: boolean;
  updatedAt: number;
};

export type ClientSeatInfo = {
  seat: number;
  userId: string;
  name: string;
  avatarUrl: string | null;
  online: boolean;
  trustee: boolean;
  bot?: BotLevel;
  alive: boolean;
  role: SpyRole | null;
};

export type ClientState = {
  gameId: string;
  conversationId: string;
  starterId: string;
  status: SpyStatus;
  config: SpyConfig;
  seats: (ClientSeatInfo | null)[];
  spectators: { userId: string; name: string; avatarUrl: string | null; online: boolean }[];
  round: number;
  phase: SpyPhase | null;
  turnSeat: number;
  describes: Record<number, string>;
  votes: Record<number, number | null>;
  history: { round: number; seat: number; text: string }[];
  phaseEndsAt: number;
  eliminatedSeat: number | null;
  pendingGuessSeat: number | null;
  winner: SpyRole | null;
  settle: SpyState["settle"];
  answer?: string;
};

export function seatOf(state: SpyState, uid: string): number | null {
  return state.players.find((p) => p.userId === uid)?.seat ?? null;
}

export function seatedPlayers(state: SpyState): SpyPlayer[] {
  return state.players.filter((p) => p.seat !== null).sort((a, b) => a.seat! - b.seat!);
}

export function playerAtSeat(state: SpyState, seat: number): SpyPlayer | undefined {
  return state.players.find((p) => p.seat === seat);
}

export function sanitize(state: SpyState): ClientState {
  const seats: (ClientSeatInfo | null)[] = Array.from({ length: MAX_SEATS }, () => null);
  const spectators: ClientState["spectators"] = [];
  const revealAll = state.status === "finished";
  const revealEliminated = (state.phase === "reveal" || state.phase === "guess") && state.eliminatedSeat !== null;
  const revealVotes = state.phase === "reveal" || state.phase === "guess" || state.status === "finished";
  const votes: Record<number, number | null> = revealVotes
    ? state.votes
    : (Object.fromEntries(Object.keys(state.votes).map((k) => [k, -1])) as Record<number, number | null>);
  for (const p of state.players) {
    if (p.seat === null) {
      spectators.push({ userId: p.userId, name: p.name, avatarUrl: p.avatarUrl, online: p.online });
      continue;
    }
    const showRole = revealAll || (revealEliminated && p.seat === state.eliminatedSeat);
    seats[p.seat] = {
      seat: p.seat,
      userId: p.userId,
      name: p.name,
      avatarUrl: p.avatarUrl,
      online: p.online,
      trustee: !!state.trustee[p.userId],
      ...(p.bot ? { bot: p.bot } : {}),
      alive: p.alive,
      role: showRole ? p.role : null,
    };
  }
  return {
    gameId: state.gameId,
    conversationId: state.conversationId,
    starterId: state.starterId,
    status: state.status,
    config: state.config,
    seats,
    spectators,
    round: state.round,
    phase: state.phase,
    turnSeat: state.turnSeat,
    describes: state.describes,
    votes,
    history: state.history,
    phaseEndsAt: state.phaseEndsAt,
    eliminatedSeat: state.eliminatedSeat,
    pendingGuessSeat: state.pendingGuessSeat,
    winner: state.winner,
    settle: state.settle,
    ...(revealAll && state.words
      ? { answer: `平民词：${state.words.civilian}｜卧底词：${state.words.undercover}` }
      : {}),
  };
}
