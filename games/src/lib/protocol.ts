export type Player = {
  userId: string;
  name: string;
  avatarUrl: string | null;
  score: number;
  online: boolean;
  guest: boolean;
};

export type StrokePoint = [number, number];

export type Stroke =
  | { t: "pen" | "eraser"; c: string; s: number; p: StrokePoint[] }
  | { t: "clear" };

export type RoundPhase = "picking" | "drawing" | "roundEnd";

export type Round = {
  n: number;
  drawerId: string;
  choices: string[];
  word: string | null;
  phase: RoundPhase;
  pickEndsAt: number;
  endsAt: number;
  nextRoundAt: number;
  guessed: string[];
  gainedMap: Record<string, number>;
};

export type GameState = {
  gameId: string;
  conversationId: string;
  starterId: string;
  status: "lobby" | "playing" | "finished";
  players: Player[];
  totalRounds: number;
  round: Round | null;
  words: string[];
  reportedPlaying: boolean;
  updatedAt: number;
};

export type ClientRound = {
  n: number;
  total: number;
  drawerId: string;
  phase: RoundPhase;
  pickEndsAt: number;
  endsAt: number;
  nextRoundAt: number;
  guessed: string[];
  wordLen: number;
  revealWord: string | null;
};

export type ClientState = {
  gameId: string;
  conversationId: string;
  starterId: string;
  status: GameState["status"];
  players: Player[];
  round: ClientRound | null;
  words: string[];
};

export type GuessEvent = {
  userId: string;
  name: string;
  text: string;
  correct: boolean;
  gained?: number;
  total?: number;
};

export type RoundSummaryEvent = {
  n: number;
  word: string | null;
  gains: { userId: string; name: string; gained: number }[];
  drawerName: string;
  drawerGain: number;
};

export function sanitize(state: GameState): ClientState {
  const r = state.round;
  return {
    gameId: state.gameId,
    conversationId: state.conversationId,
    starterId: state.starterId,
    status: state.status,
    players: state.players,
    words: state.words,
    round: r
      ? {
          n: r.n,
          total: state.totalRounds,
          drawerId: r.drawerId,
          phase: r.phase,
          pickEndsAt: r.pickEndsAt,
          endsAt: r.endsAt,
          nextRoundAt: r.nextRoundAt,
          guessed: r.guessed,
          wordLen: r.word ? Array.from(r.word).length : 0,
          revealWord: r.phase === "roundEnd" || state.status === "finished" ? r.word : null,
        }
      : null,
  };
}
