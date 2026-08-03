import type { Server } from "socket.io";
import type { BotLevel, SpyPlayer, SpyRole, SpyState } from "./protocol";
import { MAX_SEATS, playerAtSeat, sanitize, seatOf, seatedPlayers } from "./protocol";
import { clearSeatedGame, deleteSpyState, loadSpyState, loadSeatedGame, saveSpyState, saveSeatedGame, withSpyLock } from "./store";
import { reportToMain } from "@/lib/main-api";
import { userRoom } from "@/lib/rooms";
import { normalizeGuess } from "./words";
import { aiConfigured, decideDescribeAI, decideGuessAI, decideVoteAI, genWordPairAI } from "./ai-bot";

const MAX_BOTS = 9;
const MIN_PLAYERS = 4;

const DESCRIBE_MS = 60_000;
const VOTE_MS = 60_000;
const REVEAL_MS = 5_000;
const GUESS_MS = 30_000;
const MAX_TIE_STREAK = 2;
const TICK_TOLERANCE = 2_000;

export const spyRoom = (id: string) => `spy:${id}`;

export class HandlerError extends Error {}

export function broadcastState(io: Server, state: SpyState) {
  io.to(spyRoom(state.gameId)).emit("spy:state", sanitize(state));
}

function buildScoresReport(state: SpyState) {
  return [...seatedPlayers(state)]
    .sort((a, b) => b.score - a.score)
    .map((p) => ({ userId: p.userId, name: p.name, avatarUrl: p.avatarUrl, score: p.score }));
}

function wordOf(state: SpyState, p: SpyPlayer): string | null {
  if (!state.words) return null;
  if (p.role === "civilian") return state.words.civilian;
  if (p.role === "undercover") return state.words.undercover;
  return null;
}

function describeContainsOwnWord(state: SpyState, seat: number, text: string): boolean {
  const p = playerAtSeat(state, seat);
  const word = p ? wordOf(state, p) : null;
  if (!word) return false;
  return normalizeGuess(text).includes(normalizeGuess(word));
}

function firstAliveSeat(state: SpyState): number | null {
  for (let seat = 0; seat < MAX_SEATS; seat++) {
    const p = playerAtSeat(state, seat);
    if (p && p.alive) return seat;
  }
  return null;
}

function nextAliveSeat(state: SpyState, fromSeat: number): number | null {
  for (let i = 1; i <= MAX_SEATS; i++) {
    const seat = (fromSeat + i) % MAX_SEATS;
    const p = playerAtSeat(state, seat);
    if (p && p.alive) return seat;
  }
  return null;
}

function allDescribed(state: SpyState): boolean {
  for (let seat = 0; seat < MAX_SEATS; seat++) {
    const p = playerAtSeat(state, seat);
    if (p && p.alive && state.describes[seat] === undefined) return false;
  }
  return true;
}

function allVoted(state: SpyState): boolean {
  for (let seat = 0; seat < MAX_SEATS; seat++) {
    const p = playerAtSeat(state, seat);
    if (p && p.alive && state.votes[seat] === undefined) return false;
  }
  return true;
}

async function assignRolesLocked(io: Server, state: SpyState): Promise<void> {
  const words = await genWordPairAI();
  if (!words) throw new HandlerError("词库生成失败，请检查 AI 配置或重试");
  state.words = words;
  const seated = seatedPlayers(state);
  const shuffled = [...seated];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const roles: SpyRole[] = [];
  for (let i = 0; i < state.config.undercoverCount; i++) roles.push("undercover");
  if (state.config.hasBlank) roles.push("blank");
  while (roles.length < shuffled.length) roles.push("civilian");
  shuffled.forEach((p, idx) => {
    p.role = roles[idx];
    p.alive = true;
  });
  for (const p of seated) {
    if (p.bot) continue;
    io.to(userRoom(p.userId)).emit("spy:word", { gameId: state.gameId, word: wordOf(state, p) });
  }
}

function startDescribeLocked(state: SpyState): void {
  state.phase = "describe";
  state.describes = {};
  state.votes = {};
  state.turnSeat = firstAliveSeat(state) ?? 0;
  state.phaseEndsAt = Date.now() + DESCRIBE_MS;
}

function startVoteLocked(state: SpyState): void {
  state.phase = "vote";
  state.phaseEndsAt = Date.now() + VOTE_MS;
}

function startRevealLocked(state: SpyState): void {
  state.phase = "reveal";
  state.phaseEndsAt = Date.now() + REVEAL_MS;
}

function advanceDescribeLocked(state: SpyState): void {
  if (allDescribed(state)) {
    startVoteLocked(state);
    return;
  }
  const next = nextAliveSeat(state, state.turnSeat);
  if (next !== null) {
    state.turnSeat = next;
    state.phaseEndsAt = Date.now() + DESCRIBE_MS;
  } else {
    startVoteLocked(state);
  }
}

function tallyLocked(state: SpyState): void {
  const counts: Record<number, number> = {};
  for (const key of Object.keys(state.votes)) {
    const target = state.votes[Number(key)];
    if (target === null || target === undefined) continue;
    counts[target] = (counts[target] ?? 0) + 1;
  }
  let best: number | null = null;
  let bestCount = 0;
  let tie = false;
  for (const [seat, c] of Object.entries(counts)) {
    if (c > bestCount) {
      best = Number(seat);
      bestCount = c;
      tie = false;
    } else if (c === bestCount) {
      tie = true;
    }
  }
  if (best !== null && !tie) {
    state.eliminatedSeat = best;
    const p = playerAtSeat(state, best);
    if (p) p.alive = false;
    state.tieStreak = 0;
  } else {
    state.eliminatedSeat = null;
    state.tieStreak++;
  }
}

function checkWin(state: SpyState): "civilian" | "undercover" | null {
  let C = 0;
  let U = 0;
  let B = 0;
  for (const p of seatedPlayers(state)) {
    if (!p.alive) continue;
    if (p.role === "civilian") C++;
    else if (p.role === "undercover") U++;
    else if (p.role === "blank") B++;
  }
  if (U === 0) return "civilian";
  if (U >= C + B) return "undercover";
  return null;
}

async function finishLocked(io: Server, state: SpyState): Promise<void> {
  if (state.status === "finished") return;
  state.status = "finished";
  const winner = state.winner;
  if (winner) {
    for (const p of seatedPlayers(state)) {
      const won = p.role === winner || (winner === "civilian" && p.role === "blank");
      if (won) p.score += 100;
    }
    state.settle = {
      winner,
      scores: seatedPlayers(state).map((p) => ({
        uid: p.userId,
        name: p.name,
        avatarUrl: p.avatarUrl,
        role: p.role,
        score: p.score,
      })),
    };
  }
  const scores = buildScoresReport(state);
  await saveSpyState(state);
  broadcastState(io, state);
  io.to(spyRoom(state.gameId)).emit("spy:settled", { winner, scores });
  if (state.words) {
    void reportToMain({
      gameId: state.gameId,
      status: "finished",
      answer: `平民词：${state.words.civilian}｜卧底词：${state.words.undercover}`,
      scores,
      rounds: state.round,
    });
  }
}

function applyDescribeLocked(io: Server, state: SpyState, seat: number, text: string): void {
  state.describes[seat] = text;
  state.history.push({ round: state.round, seat, text });
  io.to(spyRoom(state.gameId)).emit("spy:action", { kind: "describe", seat, text });
  advanceDescribeLocked(state);
}

function applyVoteLocked(io: Server, state: SpyState, seat: number, target: number | null): void {
  state.votes[seat] = target;
  io.to(spyRoom(state.gameId)).emit("spy:action", { kind: "vote", seat });
  if (allVoted(state)) {
    tallyLocked(state);
    startRevealLocked(state);
  }
}

async function nextRoundOrFinishLocked(io: Server, state: SpyState): Promise<void> {
  if (state.tieStreak >= MAX_TIE_STREAK) {
    state.winner = checkWin(state);
    await finishLocked(io, state);
    return;
  }
  state.round++;
  state.eliminatedSeat = null;
  startDescribeLocked(state);
  await saveSpyState(state);
  broadcastState(io, state);
}

async function afterGuessLocked(io: Server, state: SpyState): Promise<void> {
  const w = checkWin(state);
  if (w) {
    state.winner = w;
    await finishLocked(io, state);
    return;
  }
  await nextRoundOrFinishLocked(io, state);
}

async function applyGuessLocked(io: Server, state: SpyState, word: string | null): Promise<void> {
  if (word && state.words && normalizeGuess(word) === normalizeGuess(state.words.civilian)) {
    state.winner = "blank";
    state.pendingGuessSeat = null;
    await finishLocked(io, state);
    return;
  }
  state.pendingGuessSeat = null;
  await afterGuessLocked(io, state);
}

async function tickLocked(io: Server, state: SpyState): Promise<void> {
  if (state.status !== "playing") return;
  const now = Date.now();
  if (state.phase === "describe") {
    const current = playerAtSeat(state, state.turnSeat);
    if (current && current.alive && state.trustee[current.userId]) {
      const text = await decideDescribeAI(state, state.turnSeat);
      applyDescribeLocked(io, state, state.turnSeat, text ?? "");
      await saveSpyState(state);
      broadcastState(io, state);
      return;
    }
  } else if (state.phase === "vote") {
    let tSeat: number | null = null;
    for (let s = 0; s < MAX_SEATS; s++) {
      const p = playerAtSeat(state, s);
      if (p && p.alive && state.votes[s] === undefined && state.trustee[p.userId]) {
        tSeat = s;
        break;
      }
    }
    if (tSeat !== null) {
      const target = await decideVoteAI(state, tSeat);
      applyVoteLocked(io, state, tSeat, target ?? null);
      await saveSpyState(state);
      broadcastState(io, state);
      return;
    }
  } else if (state.phase === "guess") {
    const gSeat = state.pendingGuessSeat;
    const gp = gSeat !== null ? playerAtSeat(state, gSeat) : undefined;
    if (gp && state.trustee[gp.userId]) {
      const word = await decideGuessAI(state, gSeat as number);
      await applyGuessLocked(io, state, word);
      return;
    }
  }
  if (state.phase === "describe" && now > state.phaseEndsAt + TICK_TOLERANCE) {
    const seat = state.turnSeat;
    state.describes[seat] = "";
    io.to(spyRoom(state.gameId)).emit("spy:action", { kind: "describe", seat, text: "" });
    advanceDescribeLocked(state);
    await saveSpyState(state);
    broadcastState(io, state);
  } else if (state.phase === "vote" && now > state.phaseEndsAt + TICK_TOLERANCE) {
    for (let seat = 0; seat < MAX_SEATS; seat++) {
      const p = playerAtSeat(state, seat);
      if (p && p.alive && state.votes[seat] === undefined) state.votes[seat] = null;
    }
    tallyLocked(state);
    startRevealLocked(state);
    await saveSpyState(state);
    broadcastState(io, state);
  } else if (state.phase === "reveal" && now > state.phaseEndsAt + TICK_TOLERANCE) {
    if (state.eliminatedSeat !== null) {
      const ep = playerAtSeat(state, state.eliminatedSeat);
      if (ep?.role === "blank") {
        state.phase = "guess";
        state.pendingGuessSeat = state.eliminatedSeat;
        state.phaseEndsAt = Date.now() + GUESS_MS;
        await saveSpyState(state);
        broadcastState(io, state);
        return;
      }
    }
    const w = checkWin(state);
    if (w) {
      state.winner = w;
      await finishLocked(io, state);
    } else {
      await nextRoundOrFinishLocked(io, state);
    }
  } else if (state.phase === "guess" && now > state.phaseEndsAt + TICK_TOLERANCE) {
    await applyGuessLocked(io, state, null);
  }
}

export type MutateResult<T> = { ok: true; value?: T } | { ok: false; error: string };

const botTimers = new Map<string, { timer: NodeJS.Timeout; key: string }>();

const botTimerSlot = (gameId: string, slot: string) => `${gameId}|${slot}`;

async function botActLocked(io: Server, state: SpyState): Promise<void> {
  if (state.status !== "playing") return;
  if (state.phase === "guess") {
    const gSeat = state.pendingGuessSeat;
    const gp = gSeat !== null ? playerAtSeat(state, gSeat) : undefined;
    if (!gp?.bot) return;
    const word = await decideGuessAI(state, gSeat as number);
    await applyGuessLocked(io, state, word);
    return;
  }
  if (state.phase === "describe") {
    const seat = state.turnSeat;
    const p = playerAtSeat(state, seat);
    if (!p?.bot || !p.alive) return;
    const text = await decideDescribeAI(state, seat);
    applyDescribeLocked(io, state, seat, text ?? "");
    await saveSpyState(state);
    broadcastState(io, state);
  }
}

async function botVoteAct(io: Server, gameId: string, seat: number): Promise<void> {
  const snapshot = await loadSpyState(gameId);
  if (!snapshot || snapshot.status !== "playing" || snapshot.phase !== "vote") return;
  const p = playerAtSeat(snapshot, seat);
  if (!p?.bot || !p.alive || snapshot.votes[seat] !== undefined) return;
  const target = await decideVoteAI(snapshot, seat);
  await mutateSpy(io, gameId, async (s) => {
    if (s.status !== "playing" || s.phase !== "vote") return;
    const sp = playerAtSeat(s, seat);
    if (!sp?.bot || !sp.alive || s.votes[seat] !== undefined) return;
    applyVoteLocked(io, s, seat, target ?? null);
    await saveSpyState(s);
    broadcastState(io, s);
  });
}

function scheduleBot(io: Server, state: SpyState): void {
  const gameId = state.gameId;
  const wanted = new Map<string, string>();
  if (state.status === "playing" && state.phase === "describe") {
    const p = playerAtSeat(state, state.turnSeat);
    if (p?.bot && p.alive) wanted.set(`describe:${state.turnSeat}`, `describe:${state.turnSeat}:${state.phaseEndsAt}`);
  } else if (state.status === "playing" && state.phase === "vote") {
    for (let s = 0; s < MAX_SEATS; s++) {
      const p = playerAtSeat(state, s);
      if (p && p.alive && p.bot && state.votes[s] === undefined) wanted.set(`vote:${s}`, `vote:${s}:${state.phaseEndsAt}`);
    }
  } else if (state.status === "playing" && state.phase === "guess") {
    const gSeat = state.pendingGuessSeat;
    const gp = gSeat !== null ? playerAtSeat(state, gSeat) : undefined;
    if (gp?.bot) wanted.set(`guess:${gSeat}`, `guess:${gSeat}:${state.phaseEndsAt}`);
  }

  const prefix = `${gameId}|`;
  for (const [mapKey, entry] of [...botTimers]) {
    if (!mapKey.startsWith(prefix)) continue;
    const slot = mapKey.slice(prefix.length);
    if (wanted.get(slot) !== entry.key) {
      clearTimeout(entry.timer);
      botTimers.delete(mapKey);
    }
  }

  for (const [slot, key] of wanted) {
    const mapKey = botTimerSlot(gameId, slot);
    if (botTimers.has(mapKey)) continue;
    const delay = 800 + Math.floor(Math.random() * 1200);
    const timer = setTimeout(() => {
      botTimers.delete(mapKey);
      if (slot.startsWith("vote:")) {
        void botVoteAct(io, gameId, Number(slot.slice(5))).catch((err) => console.error("[spy] bot vote failed", gameId, err));
      } else {
        void mutateSpy(io, gameId, async (s) => {
          await botActLocked(io, s);
        }).catch((err) => console.error("[spy] bot act failed", gameId, err));
      }
    }, delay);
    botTimers.set(mapKey, { timer, key });
  }
}

export async function mutateSpy<T>(
  io: Server,
  gameId: string,
  fn: (state: SpyState) => Promise<T | void>
): Promise<MutateResult<T>> {
  return withSpyLock(gameId, async () => {
    const state = await loadSpyState(gameId);
    if (!state) return { ok: false, error: "游戏不存在或已结束" };
    await tickLocked(io, state);
    const value = await fn(state);
    scheduleBot(io, state);
    return { ok: true, value: value as T };
  });
}

export async function handleJoin(
  io: Server,
  gameId: string,
  player: { uid: string; name: string; avatarUrl: string | null }
): Promise<MutateResult<{ word?: string | null }>> {
  return mutateSpy(io, gameId, async (state) => {
    if (state.status === "finished") return {};
    const existing = state.players.find((p) => p.userId === player.uid);
    if (existing) {
      existing.online = true;
      delete state.trustee[player.uid];
      await saveSpyState(state);
      broadcastState(io, state);
      if (state.status === "playing" && existing.role) return { word: wordOf(state, existing) };
      return {};
    }
    state.players.push({
      userId: player.uid,
      name: player.name,
      avatarUrl: player.avatarUrl,
      online: true,
      seat: null,
      role: null,
      alive: true,
      score: 0,
    });
    await saveSpyState(state);
    broadcastState(io, state);
    return {};
  });
}

async function forceLeaveOtherGame(io: Server, otherGameId: string, uid: string): Promise<void> {
  await mutateSpy(io, otherGameId, async (state) => {
    const p = state.players.find((x) => x.userId === uid);
    if (!p) return;
    if (state.status === "lobby") {
      if (p.seat !== null) p.seat = null;
    } else if (state.status === "playing") {
      p.online = false;
      if (p.seat !== null) state.trustee[uid] = true;
    } else {
      return;
    }
    await saveSpyState(state);
    broadcastState(io, state);
  });
}

export async function handleTakeSeat(
  io: Server,
  gameId: string,
  uid: string,
  seat: unknown
): Promise<MutateResult<void>> {
  const prev = await loadSeatedGame(uid);
  if (prev && prev !== gameId) {
    await forceLeaveOtherGame(io, prev, uid).catch((err) => console.error("[spy] force leave failed", prev, err));
  }
  return mutateSpy(io, gameId, async (state) => {
    if (state.status !== "lobby") throw new HandlerError("游戏已开始，只能旁观");
    if (typeof seat !== "number" || seat < 0 || seat > MAX_SEATS - 1 || !Number.isInteger(seat)) throw new HandlerError("无效座位");
    if (playerAtSeat(state, seat)) throw new HandlerError("该座位已被占用");
    const me = state.players.find((p) => p.userId === uid);
    if (!me) throw new HandlerError("请先加入游戏");
    if (me.seat !== null) throw new HandlerError("你已有座位");

    me.seat = seat;
    await saveSeatedGame(uid, gameId);
    await saveSpyState(state);
    broadcastState(io, state);
  });
}

export async function handleLeaveSeat(io: Server, gameId: string, uid: string): Promise<MutateResult<void>> {
  return mutateSpy(io, gameId, async (state) => {
    if (state.status !== "lobby") throw new HandlerError("游戏已开始");
    const me = state.players.find((p) => p.userId === uid);
    if (!me || me.seat === null) return;
    me.seat = null;
    await clearSeatedGame(uid, gameId);
    await saveSpyState(state);
    broadcastState(io, state);
  });
}

export async function handleAddBot(io: Server, gameId: string, uid: string, seat: unknown, level: unknown): Promise<MutateResult<void>> {
  return mutateSpy(io, gameId, async (state) => {
    if (state.starterId !== uid) throw new HandlerError("只有发起人可以添加人机");
    if (state.status !== "lobby") throw new HandlerError("游戏已开始");
    if (typeof seat !== "number" || seat < 0 || seat > MAX_SEATS - 1 || !Number.isInteger(seat)) throw new HandlerError("无效座位");
    if (level !== "ai") throw new HandlerError("无效人机难度");
    if (level === "ai" && !aiConfigured()) throw new HandlerError("AI 人机未配置模型，暂不可用");
    if (playerAtSeat(state, seat)) throw new HandlerError("该座位已被占用");
    const botCount = state.players.filter((p) => p.bot).length;
    if (botCount >= MAX_BOTS) throw new HandlerError(`最多添加 ${MAX_BOTS} 个人机`);

    const botUid = `bot:${seat}`;
    const sameLevel = state.players.filter((p) => p.bot === level).length;
    const name = `AI人机${sameLevel + 1}`;
    state.players.push({
      userId: botUid,
      name,
      avatarUrl: null,
      online: true,
      seat,
      bot: level as BotLevel,
      role: null,
      alive: true,
      score: 0,
    });
    await saveSpyState(state);
    broadcastState(io, state);
  });
}

export async function handleRemoveBot(io: Server, gameId: string, uid: string, seat: unknown): Promise<MutateResult<void>> {
  return mutateSpy(io, gameId, async (state) => {
    if (state.starterId !== uid) throw new HandlerError("只有发起人可以移除人机");
    if (state.status !== "lobby") throw new HandlerError("游戏已开始");
    if (typeof seat !== "number" || seat < 0 || seat > MAX_SEATS - 1 || !Number.isInteger(seat)) throw new HandlerError("无效座位");
    const target = playerAtSeat(state, seat);
    if (!target?.bot) throw new HandlerError("该座位不是人机");
    state.players = state.players.filter((p) => p.userId !== target.userId);
    await saveSpyState(state);
    broadcastState(io, state);
  });
}

export async function handleStart(io: Server, gameId: string, uid: string): Promise<MutateResult<void>> {
  return mutateSpy(io, gameId, async (state) => {
    if (state.starterId !== uid) throw new HandlerError("只有发起人可以开始游戏");
    if (state.status !== "lobby") throw new HandlerError("游戏已开始");
    const seated = seatedPlayers(state);
    if (seated.length < MIN_PLAYERS || seated.some((p) => !p.online)) {
      throw new HandlerError(`需要至少 ${MIN_PLAYERS} 名玩家入座且在线`);
    }
    if (seated.every((p) => p.bot)) throw new HandlerError("至少需要 1 名真人玩家");
    const roleCount = state.config.undercoverCount + (state.config.hasBlank ? 1 : 0);
    if (roleCount >= seated.length) throw new HandlerError("角色配置超出人数，需至少留 1 名平民");
    state.status = "playing";
    state.round = 1;
    await assignRolesLocked(io, state);
    startDescribeLocked(state);
    if (!state.reportedPlaying) {
      state.reportedPlaying = true;
      void reportToMain({ gameId: state.gameId, status: "playing" });
    }
    await saveSpyState(state);
    broadcastState(io, state);
  });
}

export async function handleConfig(
  io: Server,
  gameId: string,
  uid: string,
  config: unknown
): Promise<MutateResult<void>> {
  return mutateSpy(io, gameId, async (state) => {
    if (state.starterId !== uid) throw new HandlerError("只有发起人可以修改配置");
    if (state.status !== "lobby") throw new HandlerError("游戏已开始");
    const c = config as { undercoverCount?: unknown; hasBlank?: unknown } | undefined;
    const uc = c?.undercoverCount;
    if (uc !== 1 && uc !== 2) throw new HandlerError("卧底数只能为 1 或 2");
    state.config = { undercoverCount: uc, hasBlank: !!c?.hasBlank };
    await saveSpyState(state);
    broadcastState(io, state);
  });
}

export async function handleDescribe(
  io: Server,
  gameId: string,
  uid: string,
  text: unknown
): Promise<MutateResult<void>> {
  return mutateSpy(io, gameId, async (state) => {
    if (state.status !== "playing" || state.phase !== "describe") throw new HandlerError("当前不能发言");
    const seat = seatOf(state, uid);
    if (seat === null || seat !== state.turnSeat) throw new HandlerError("还没轮到你发言");
    const me = playerAtSeat(state, seat);
    if (!me || !me.alive) throw new HandlerError("你已出局");
    if (typeof text !== "string" || !text.trim() || text.trim().length > 100) throw new HandlerError("发言需在 100 字以内");
    if (describeContainsOwnWord(state, seat, text)) throw new HandlerError("不能直接说出原词，请换个说法描述");
    applyDescribeLocked(io, state, seat, text.trim());
    await saveSpyState(state);
    broadcastState(io, state);
  });
}

export async function handleVote(
  io: Server,
  gameId: string,
  uid: string,
  target: unknown
): Promise<MutateResult<void>> {
  return mutateSpy(io, gameId, async (state) => {
    if (state.status !== "playing" || state.phase !== "vote") throw new HandlerError("当前不能投票");
    const seat = seatOf(state, uid);
    if (seat === null) throw new HandlerError("你未入座");
    const me = playerAtSeat(state, seat);
    if (!me || !me.alive) throw new HandlerError("你已出局");
    if (state.votes[seat] !== undefined) throw new HandlerError("你已投过票");
    if (target !== null) {
      if (typeof target !== "number" || !Number.isInteger(target)) throw new HandlerError("无效目标");
      if (target === seat) throw new HandlerError("不能投自己");
      const tp = playerAtSeat(state, target);
      if (!tp || !tp.alive) throw new HandlerError("无效目标");
    }
    applyVoteLocked(io, state, seat, target as number | null);
    await saveSpyState(state);
    broadcastState(io, state);
  });
}

export async function handleGuess(
  io: Server,
  gameId: string,
  uid: string,
  word: unknown
): Promise<MutateResult<void>> {
  return mutateSpy(io, gameId, async (state) => {
    if (state.status !== "playing" || state.phase !== "guess") throw new HandlerError("当前不能猜词");
    const seat = seatOf(state, uid);
    if (seat === null || seat !== state.pendingGuessSeat) throw new HandlerError("你不是待猜词的白板");
    if (typeof word !== "string" || !word.trim() || word.trim().length > 8) throw new HandlerError("猜词需在 8 字以内");
    await applyGuessLocked(io, state, word.trim());
  });
}

export async function handleTrustee(io: Server, gameId: string, uid: string, on: unknown): Promise<MutateResult<void>> {
  return mutateSpy(io, gameId, async (state) => {
    if (state.status !== "playing") throw new HandlerError("游戏未开始");
    const seat = seatOf(state, uid);
    if (seat === null) throw new HandlerError("旁观者无法托管");
    state.trustee[uid] = on !== false;
    await saveSpyState(state);
    broadcastState(io, state);
  });
}

export async function handleDisconnect(io: Server, gameId: string, uid: string): Promise<void> {
  await mutateSpy(io, gameId, async (state) => {
    const player = state.players.find((p) => p.userId === uid);
    if (!player || !player.online) return;
    player.online = false;

    const anyOnline = state.players.some((p) => p.online && !p.bot);
    if (state.status === "lobby") {
      if (player.seat !== null) {
        player.seat = null;
        await clearSeatedGame(uid, gameId);
      }
      if (!anyOnline) {
        for (const p of state.players) {
          if (p.seat !== null && !p.bot) await clearSeatedGame(p.userId, gameId);
        }
        await deleteSpyState(gameId);
        void reportToMain({ gameId, status: "cancelled" });
        return;
      }
    } else if (state.status === "playing") {
      if (!anyOnline) {
        state.status = "finished";
        state.settle = null;
        state.winner = null;
        for (const p of seatedPlayers(state)) {
          if (!p.bot) await clearSeatedGame(p.userId, gameId);
        }
        await saveSpyState(state);
        void reportToMain({ gameId, status: "cancelled" });
        return;
      }
      if (player.seat !== null) {
        state.trustee[uid] = true;
      }
    }
    await saveSpyState(state);
    broadcastState(io, state);
  });
}

export async function handlePing(io: Server, gameId: string): Promise<void> {
  await mutateSpy(io, gameId, async () => {});
}
