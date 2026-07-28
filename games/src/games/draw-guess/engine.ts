import type { Server } from "socket.io";
import type { GameState, GameTitle, Player } from "./protocol";
import { sanitize } from "./protocol";
import { pickWords, normalizeGuess } from "./words";
import {
  loadState,
  saveState,
  deleteState,
  clearStrokes,
} from "./store";
import { withGameLock } from "../../lib/lock";
import { userRoom } from "../../lib/rooms";
import { reportToMain } from "../../lib/main-api";

function buildScoresReport(state: GameState) {
  return [...state.players]
    .sort((a, b) => b.score - a.score)
    .map((p) => ({ userId: p.userId, name: p.name, avatarUrl: p.avatarUrl, score: p.score }));
}

const PICK_MS = 20_000;
const DRAW_MS = 90_000;
const ROUND_END_MS = 5_000;
const TICK_TOLERANCE = 2_000;

export const gameRoom = (id: string) => `game:${id}`;

export function broadcastState(io: Server, state: GameState) {
  io.to(gameRoom(state.gameId)).emit("game:state", sanitize(state));
  const r = state.round;
  if (r && r.phase !== "roundEnd") {
    io.to(userRoom(r.drawerId)).emit("game:round-private", {
      n: r.n,
      choices: r.phase === "picking" ? r.choices.map((c) => c.w) : undefined,
      word: r.word ?? undefined,
    });
  }
}

function nonGuests(state: GameState): Player[] {
  return state.players.filter((p) => !p.guest);
}

function statOf(state: GameState, uid: string) {
  state.stats ??= {};
  return (state.stats[uid] ??= { drawGain: 0, guesses: 0, fastestMs: null, zeroRounds: 0 });
}

function startRound(state: GameState, n: number): boolean {
  const players = nonGuests(state);
  while (n <= state.totalRounds && !players[n - 1]?.online) n++;
  if (n > state.totalRounds) return false;
  const drawer = players[n - 1];
  state.round = {
    n,
    drawerId: drawer.userId,
    choices: pickWords(3),
    word: null,
    phase: "picking",
    pickEndsAt: Date.now() + PICK_MS,
    endsAt: 0,
    nextRoundAt: 0,
    guessed: [],
    gainedMap: {},
    hintsShown: 0,
  };
  return true;
}

async function endRoundLocked(io: Server, state: GameState): Promise<void> {
  const r = state.round;
  if (!r || r.phase === "roundEnd") return;
  r.phase = "roundEnd";
  r.nextRoundAt = Date.now() + ROUND_END_MS;
  if (r.word) state.words.push(r.word);
  const gains = Object.entries(r.gainedMap)
    .map(([userId, gained]) => ({
      userId,
      name: state.players.find((p) => p.userId === userId)?.name ?? "玩家",
      gained,
    }))
    .sort((a, b) => b.gained - a.gained);
  const summary = {
    n: r.n,
    word: r.word,
    gains,
    drawerName: state.players.find((p) => p.userId === r.drawerId)?.name ?? "画者",
    drawerGain: 10 * gains.length,
  };
  const drawerStats = statOf(state, r.drawerId);
  drawerStats.drawGain += summary.drawerGain;
  if (gains.length === 0) drawerStats.zeroRounds += 1;
  await clearStrokes(state.gameId);
  io.to(gameRoom(state.gameId)).emit("game:strokes-clear");
  io.to(gameRoom(state.gameId)).emit("game:round-summary", summary);
  await saveState(state);
  broadcastState(io, state);
}

function computeTitles(state: GameState): GameTitle[] {
  const titles: GameTitle[] = [];
  const name = (uid: string) => state.players.find((p) => p.userId === uid)?.name ?? "玩家";
  const entries = Object.entries(state.stats ?? {});
  const painter = entries.filter(([, s]) => s.drawGain > 0).sort((a, b) => b[1].drawGain - a[1].drawGain)[0];
  if (painter) titles.push({ key: "painter", label: "神笔马良", userId: painter[0], name: name(painter[0]) });
  const brain = entries
    .filter(([, s]) => s.fastestMs != null)
    .sort((a, b) => (a[1].fastestMs ?? Infinity) - (b[1].fastestMs ?? Infinity))[0];
  if (brain) titles.push({ key: "brain", label: "最强大脑", userId: brain[0], name: name(brain[0]) });
  const abstract = entries.filter(([, s]) => s.zeroRounds > 0).sort((a, b) => b[1].zeroRounds - a[1].zeroRounds)[0];
  if (abstract) titles.push({ key: "abstract", label: "抽象大师", userId: abstract[0], name: name(abstract[0]) });
  return titles;
}

async function finishLocked(io: Server, state: GameState): Promise<void> {
  if (state.status === "finished") return;
  state.status = "finished";
  state.titles = computeTitles(state);
  await clearStrokes(state.gameId);
  await saveState(state);
  broadcastState(io, state);
  const scores = buildScoresReport(state);
  io.to(gameRoom(state.gameId)).emit("game:finished", { scores, words: state.words, titles: state.titles });
  void reportToMain({
    gameId: state.gameId,
    status: "finished",
    answer: state.words.join("、"),
    scores,
    rounds: state.words.length,
  });
}

async function tickLocked(io: Server, state: GameState): Promise<void> {
  if (state.status !== "playing" || !state.round) return;
  const now = Date.now();
  const r = state.round;
  if (r.phase === "picking" && now > r.pickEndsAt + TICK_TOLERANCE) {
    r.word = r.choices[Math.floor(Math.random() * r.choices.length)].w;
    r.phase = "drawing";
    r.endsAt = now + DRAW_MS;
    await saveState(state);
    broadcastState(io, state);
  } else if (r.phase === "drawing" && now > r.endsAt + TICK_TOLERANCE) {
    await endRoundLocked(io, state);
  } else if (r.phase === "drawing" && r.word) {
    const meta = r.choices.find((c) => c.w === r.word);
    if (meta) {
      const remain = r.endsAt - now;
      const want = remain <= 30_000 ? 2 : remain <= 60_000 ? 1 : 0;
      if (want > r.hintsShown) {
        r.hintsShown = want;
        await saveState(state);
        broadcastState(io, state);
      }
    }
  } else if (r.phase === "roundEnd" && now > r.nextRoundAt + TICK_TOLERANCE) {
    if (!startRound(state, r.n + 1)) {
      await finishLocked(io, state);
    } else {
      await saveState(state);
      broadcastState(io, state);
    }
  }
}

export type MutateResult<T> = { ok: true; value?: T } | { ok: false; error: string };

export async function mutateGame<T>(
  io: Server,
  gameId: string,
  fn: (state: GameState) => Promise<T | void>
): Promise<MutateResult<T>> {
  return withGameLock(gameId, async () => {
    const state = await loadState(gameId);
    if (!state) return { ok: false, error: "游戏不存在或已结束" };
    await tickLocked(io, state);
    const value = await fn(state);
    return { ok: true, value: value as T };
  });
}

export async function handleJoin(
  io: Server,
  gameId: string,
  player: { uid: string; name: string; avatarUrl: string | null }
): Promise<MutateResult<{ isNew: boolean }>> {
  return mutateGame(io, gameId, async (state) => {
    if (state.status === "finished") return { isNew: false };
    const existing = state.players.find((p) => p.userId === player.uid);
    if (existing) {
      if (!existing.online) {
        existing.online = true;
        await saveState(state);
        broadcastState(io, state);
      }
      return { isNew: false };
    }
    state.players.push({
      userId: player.uid,
      name: player.name,
      avatarUrl: player.avatarUrl,
      score: 0,
      online: true,
      guest: state.status !== "lobby",
    });
    await saveState(state);
    broadcastState(io, state);
    return { isNew: true };
  });
}

export async function handleStart(
  io: Server,
  gameId: string,
  uid: string
): Promise<MutateResult<void>> {
  return mutateGame(io, gameId, async (state) => {
    if (state.starterId !== uid) throw new HandlerError("只有发起人可以开始游戏");
    if (state.status !== "lobby") throw new HandlerError("游戏已开始");
    if (state.players.filter((p) => p.online).length < 2) {
      throw new HandlerError("至少需要 2 名玩家");
    }
    state.status = "playing";
    state.totalRounds = nonGuests(state).length;
    if (!state.reportedPlaying) {
      state.reportedPlaying = true;
      void reportToMain({ gameId: state.gameId, status: "playing" });
    }
    if (!startRound(state, 1)) throw new HandlerError("没有可用的玩家");
    await saveState(state);
    broadcastState(io, state);
  });
}

export async function handlePickWord(
  io: Server,
  gameId: string,
  uid: string,
  word: unknown
): Promise<MutateResult<void>> {
  return mutateGame(io, gameId, async (state) => {
    const r = state.round;
    if (state.status !== "playing" || !r || r.phase !== "picking") throw new HandlerError("当前不能选词");
    if (r.drawerId !== uid) throw new HandlerError("你不是本轮画者");
    if (typeof word !== "string" || !r.choices.some((c) => c.w === word)) throw new HandlerError("无效的词");
    r.word = word;
    r.phase = "drawing";
    r.endsAt = Date.now() + DRAW_MS;
    await saveState(state);
    broadcastState(io, state);
  });
}

export async function handleGuess(
  io: Server,
  gameId: string,
  player: { uid: string; name: string },
  text: unknown
): Promise<MutateResult<void>> {
  return mutateGame(io, gameId, async (state) => {
    const r = state.round;
    if (state.status !== "playing" || !r || r.phase !== "drawing" || !r.word) {
      throw new HandlerError("当前不能猜词");
    }
    if (r.drawerId === player.uid) throw new HandlerError("画者不能猜词");
    if (typeof text !== "string" || !text.trim() || text.length > 50) throw new HandlerError("无效输入");
    const trimmed = text.trim();
    if (r.guessed.includes(player.uid)) throw new HandlerError("你已经猜中了");

    const correct = normalizeGuess(trimmed) === normalizeGuess(r.word);
    let gained: number | undefined;
    let total: number | undefined;
    if (correct) {
      const now = Date.now();
      gained = 10 + Math.max(0, Math.ceil((r.endsAt - now) / 1000));
      if (r.guessed.length === 0) gained += 5;
      r.guessed.push(player.uid);
      r.gainedMap[player.uid] = gained;
      const stats = statOf(state, player.uid);
      stats.guesses += 1;
      const latency = now - (r.endsAt - DRAW_MS);
      if (stats.fastestMs == null || latency < stats.fastestMs) stats.fastestMs = latency;
      const me = state.players.find((p) => p.userId === player.uid);
      if (me) {
        me.score += gained;
        total = me.score;
      }
      const drawer = state.players.find((p) => p.userId === r.drawerId);
      if (drawer) drawer.score += 10;
    }

    io.to(gameRoom(gameId)).emit("game:guess", {
      userId: player.uid,
      name: player.name,
      text: correct ? "猜中了！" : trimmed,
      correct,
      gained,
      total,
    });

    if (correct) {
      const targets = state.players.filter((p) => p.online && p.userId !== r.drawerId);
      const allGuessed = targets.length > 0 && targets.every((p) => r.guessed.includes(p.userId));
      if (allGuessed) {
        await endRoundLocked(io, state);
        return;
      }
      await saveState(state);
      broadcastState(io, state);
    }
  });
}

export async function handleDisconnect(
  io: Server,
  gameId: string,
  uid: string
): Promise<void> {
  await mutateGame(io, gameId, async (state) => {
    const player = state.players.find((p) => p.userId === uid);
    if (!player || !player.online) return;
    player.online = false;

    const anyOnline = state.players.some((p) => p.online);
    if (state.status === "lobby") {
      if (!anyOnline) {
        await deleteState(gameId);
        void reportToMain({ gameId, status: "cancelled" });
        return;
      }
    } else if (state.status === "playing") {
      if (!anyOnline) {
        await finishLocked(io, state);
        return;
      }
      const r = state.round;
      if (r && r.drawerId === uid && r.phase !== "roundEnd") {
        await endRoundLocked(io, state);
        return;
      }
    }
    await saveState(state);
    broadcastState(io, state);
  });
}

export async function handlePing(io: Server, gameId: string): Promise<void> {
  await mutateGame(io, gameId, async () => {});
}

export class HandlerError extends Error {}
