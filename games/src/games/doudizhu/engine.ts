import type { Server } from "socket.io";
import type { Card, Hand } from "./cards";
import { analyze, autoPlay, canBeat, deal, findBeat, hasCards, removeCards, sortCards } from "./cards";
import type { BidAction, BotLevel, DdzState, SettleInfo } from "./protocol";
import { isBotUid, playerAtSeat, sanitize, seatedPlayers, seatOf } from "./protocol";
import { decideBid, decidePlay } from "./bot";
import { aiConfigured } from "./ai-bot";
import { clearSeatedGame, deleteDdzState, loadDdzState, loadSeatedGame, saveDdzState, saveSeatedGame, withDdzLock } from "./store";
import { claimRelief, fetchBalances, settleBeans } from "./beans";
import type { SettleResult } from "./beans";
import { reportToMain } from "@/lib/main-api";
import { userRoom } from "@/lib/rooms";

const BID_MS = 15_000;
const PLAY_MS = 30_000;
const TICK_TOLERANCE = 2_000;
export const BASE_SCORE = 100;
export const MIN_SEAT_BALANCE = 100;
const MAX_MULTIPLIER = 64;
const MAX_BOTS = 2;
const BOT_BALANCE = 10000;

export const ddzRoom = (id: string) => `ddz:${id}`;

export class HandlerError extends Error {}

function bumpMultiplier(state: DdzState) {
  state.multiplier = Math.min(state.multiplier * 2, MAX_MULTIPLIER);
}

function nextSeat(seat: number): number {
  return (seat + 1) % 3;
}

export function broadcastState(io: Server, state: DdzState) {
  io.to(ddzRoom(state.gameId)).emit("ddz:state", sanitize(state));
}

function emitHand(io: Server, state: DdzState, uid: string) {
  io.to(userRoom(uid)).emit("ddz:hand", { gameId: state.gameId, cards: sortCards(state.hands[uid] ?? []) });
}

async function refreshBalances(state: DdzState, uids: string[]) {
  const infos = await fetchBalances(uids.filter((u) => !isBotUid(u)));
  for (const info of infos) {
    state.balances[info.uid] = info.balance;
    state.reliefRemaining[info.uid] = info.reliefRemaining;
  }
}

function freeTurn(state: DdzState): boolean {
  return !state.lastHand || state.lastHand.seat === state.turnSeat;
}

function effectiveTarget(state: DdzState): (Hand & { seat: number }) | null {
  return freeTurn(state) ? null : state.lastHand;
}

function dealIntoState(state: DdzState) {
  const seated = seatedPlayers(state);
  const { hands, bottom } = deal();
  state.hands = {};
  seated.forEach((p, i) => {
    state.hands[p.userId] = hands[i];
  });
  state.bottom = bottom;
  state.landlordSeat = null;
  state.multiplier = 1;
  state.bombs = 0;
  state.playedHands = {};
  state.bidActions = {};
  state.candidateSeat = null;
  state.bidFinalSeat = null;
  state.bidSeat = Math.floor(Math.random() * 3);
  state.bidEndsAt = Date.now() + BID_MS;
  state.lastHand = null;
  state.passCount = 0;
  state.lastActions = {};
  state.history = [];
  state.settle = null;
  state.winner = null;
}

function startPlayingLocked(io: Server, state: DdzState) {
  const landlord = playerAtSeat(state, state.candidateSeat!);
  if (!landlord) return;
  state.landlordSeat = landlord.seat!;
  state.status = "playing";
  state.hands[landlord.userId] = sortCards([...state.hands[landlord.userId], ...state.bottom]);
  state.turnSeat = state.landlordSeat;
  state.turnEndsAt = Date.now() + PLAY_MS;
  emitHand(io, state, landlord.userId);
  io.to(ddzRoom(state.gameId)).emit("ddz:action", {
    kind: "landlord",
    seat: state.landlordSeat,
    bottom: state.bottom,
  });
}

// 返回 true 表示叫地主阶段结束(已确定地主或重新发牌)
function resolveBidLocked(io: Server, state: DdzState, action: BidAction): void {
  const seat = state.bidSeat;
  state.bidActions[seat] = action;
  io.to(ddzRoom(state.gameId)).emit("ddz:action", { kind: "bid", seat, action });

  if (action === "call" || action === "grab") {
    state.candidateSeat = seat;
    if (action === "grab") bumpMultiplier(state);
  }

  // 最后一抢已决策, 直接定地主
  if (state.bidFinalSeat != null) {
    startPlayingLocked(io, state);
    return;
  }

  const acted = Object.keys(state.bidActions).length;
  if (acted >= 3) {
    if (state.candidateSeat === null) {
      state.redealCount += 1;
      dealIntoState(state);
      io.to(ddzRoom(state.gameId)).emit("ddz:action", { kind: "redeal" });
      for (const p of seatedPlayers(state)) emitHand(io, state, p.userId);
      return;
    }
    // 有人抢过 → 叫地主的人还有最后一次抢的机会
    const anyGrab = Object.values(state.bidActions).some((a) => a === "grab");
    const callerEntry = Object.entries(state.bidActions).find(([, a]) => a === "call");
    if (anyGrab && callerEntry) {
      const callerSeat = Number(callerEntry[0]);
      state.bidFinalSeat = callerSeat;
      state.bidSeat = callerSeat;
      state.bidEndsAt = Date.now() + BID_MS;
      return;
    }
    startPlayingLocked(io, state);
    return;
  }
  state.bidSeat = nextSeat(seat);
  state.bidEndsAt = Date.now() + BID_MS;
}

async function finishLocked(io: Server, state: DdzState, winner: "landlord" | "farmers"): Promise<void> {
  if (state.status === "finished") return;
  state.status = "finished";
  state.winner = winner;

  const landlord = playerAtSeat(state, state.landlordSeat ?? -1);
  const farmers = seatedPlayers(state).filter((p) => p.userId !== landlord?.userId);
  let spring = false;
  if (landlord) {
    spring =
      winner === "landlord"
        ? farmers.every((p) => (state.playedHands[p.userId] ?? 0) === 0)
        : (state.playedHands[landlord.userId] ?? 0) <= 1;
    if (spring) bumpMultiplier(state);
  }

  const unit = BASE_SCORE * state.multiplier;
  const deltas: { uid: string; delta: number }[] = [];
  if (landlord) {
    if (winner === "landlord") {
      deltas.push({ uid: landlord.userId, delta: unit * 2 });
      for (const f of farmers) deltas.push({ uid: f.userId, delta: -unit });
    } else {
      deltas.push({ uid: landlord.userId, delta: -unit * 2 });
      for (const f of farmers) deltas.push({ uid: f.userId, delta: unit });
    }
  }

  let settle: SettleInfo | null = null;
  if (deltas.length > 0) {
    const real = deltas.filter((d) => !isBotUid(d.uid));
    const virtual = deltas.filter((d) => isBotUid(d.uid));
    let applied: SettleResult[] | null = real.length > 0 ? await settleBeans(state.gameId, real) : [];
    if (!applied) {
      console.error("[ddz] settle unavailable, reporting raw deltas", state.gameId);
      applied = real.map((d) => ({ uid: d.uid, delta: d.delta, balanceAfter: (state.balances[d.uid] ?? 0) + d.delta }));
    }
    for (const a of applied) state.balances[a.uid] = a.balanceAfter;
    for (const d of virtual) {
      const balanceAfter = (state.balances[d.uid] ?? 0) + d.delta;
      state.balances[d.uid] = balanceAfter;
      applied.push({ uid: d.uid, delta: d.delta, balanceAfter });
    }
    settle = { applied, multiplier: state.multiplier, bombs: state.bombs, spring, landlordWin: winner === "landlord" };
  }
  state.settle = settle;

  for (const p of seatedPlayers(state)) {
    if (!p.bot) await clearSeatedGame(p.userId, state.gameId);
  }

  await saveDdzState(state);
  broadcastState(io, state);
  io.to(ddzRoom(state.gameId)).emit("ddz:settled", { settle });

  if (settle) {
    const seated = seatedPlayers(state);
    void reportToMain({
      gameId: state.gameId,
      status: "finished",
      scores: settle.applied.map((a) => {
        const p = seated.find((x) => x.userId === a.uid);
        return { userId: a.uid, name: p?.name ?? "玩家", avatarUrl: p?.avatarUrl ?? null, score: a.delta };
      }),
      multiplier: state.multiplier,
      landlordId: landlord?.userId,
      landlordName: landlord?.name,
    });
  } else {
    void reportToMain({ gameId: state.gameId, status: "finished" });
  }
}

// 出一手牌(调用方已校验轮到该座位); cards 为 null 表示不出
async function applyPlayLocked(io: Server, state: DdzState, seat: number, cards: Card[] | null): Promise<void> {
  const player = playerAtSeat(state, seat);
  if (!player) return;
  const uid = player.userId;

  if (cards === null) {
    state.lastActions[seat] = { kind: "pass" };
    state.passCount += 1;
    state.history.push({ seat, action: "pass" });
    io.to(ddzRoom(state.gameId)).emit("ddz:action", { kind: "pass", seat });
  } else {
    const hand = analyze(cards);
    if (!hand) throw new HandlerError("牌型不合法");
    state.hands[uid] = removeCards(state.hands[uid] ?? [], cards);
    state.playedHands[uid] = (state.playedHands[uid] ?? 0) + 1;
    state.lastHand = { ...hand, seat };
    state.passCount = 0;
    state.lastActions[seat] = { kind: "play", cards: sortCards(cards), type: hand.type };
    state.history.push({ seat, action: "play", cards: sortCards(cards), type: hand.type });
    if (hand.type === "bomb" || hand.type === "rocket") {
      state.bombs += 1;
      bumpMultiplier(state);
    }
    io.to(ddzRoom(state.gameId)).emit("ddz:action", { kind: "play", seat, cards: sortCards(cards), type: hand.type });
    emitHand(io, state, uid);

    if ((state.hands[uid] ?? []).length === 0) {
      const winner = seat === state.landlordSeat ? "landlord" : "farmers";
      await finishLocked(io, state, winner);
      return;
    }
  }

  state.turnSeat = nextSeat(seat);
  state.turnEndsAt = Date.now() + PLAY_MS;
  await saveDdzState(state);
  broadcastState(io, state);
}

async function trusteePlayLocked(io: Server, state: DdzState): Promise<void> {
  const player = playerAtSeat(state, state.turnSeat);
  if (!player) return;
  const hand = state.hands[player.userId] ?? [];
  const target = effectiveTarget(state);
  const pick = autoPlay(hand, target);
  if (!player.bot) state.trustee[player.userId] = true;
  await applyPlayLocked(io, state, state.turnSeat, pick);
}

async function tickLocked(io: Server, state: DdzState): Promise<void> {
  const now = Date.now();
  if (state.status === "bidding") {
    if (now > state.bidEndsAt + TICK_TOLERANCE) {
      resolveBidLocked(io, state, "pass");
      await saveDdzState(state);
      broadcastState(io, state);
    }
    return;
  }
  if (state.status === "playing") {
    const current = playerAtSeat(state, state.turnSeat);
    if (current && state.trustee[current.userId]) {
      await trusteePlayLocked(io, state);
      return;
    }
    if (now > state.turnEndsAt + TICK_TOLERANCE) {
      await trusteePlayLocked(io, state);
    }
  }
}

export type MutateResult<T> = { ok: true; value?: T } | { ok: false; error: string };

const botTimers = new Map<string, { timer: NodeJS.Timeout; key: string }>();

async function botActLocked(io: Server, state: DdzState): Promise<void> {
  if (state.status === "bidding") {
    const p = playerAtSeat(state, state.bidSeat);
    if (!p?.bot) return;
    const action = await decideBid(state, state.bidSeat);
    resolveBidLocked(io, state, action);
    await saveDdzState(state);
    broadcastState(io, state);
    return;
  }
  if (state.status === "playing") {
    const p = playerAtSeat(state, state.turnSeat);
    if (!p?.bot) return;
    const cards = await decidePlay(state, state.turnSeat);
    await applyPlayLocked(io, state, state.turnSeat, cards);
  }
}

function scheduleBot(io: Server, state: DdzState): void {
  const gameId = state.gameId;
  const active = state.status === "bidding" || state.status === "playing";
  const seat = state.status === "bidding" ? state.bidSeat : state.turnSeat;
  const p = active ? playerAtSeat(state, seat) : undefined;
  if (!p?.bot) {
    const existing = botTimers.get(gameId);
    if (existing) {
      clearTimeout(existing.timer);
      botTimers.delete(gameId);
    }
    return;
  }
  const key = `${state.status}:${seat}:${state.status === "bidding" ? state.bidEndsAt : state.turnEndsAt}`;
  if (botTimers.get(gameId)?.key === key) return;
  const existing = botTimers.get(gameId);
  if (existing) clearTimeout(existing.timer);
  const base = state.status === "bidding" ? 800 : p.bot === "ai" ? 500 : 1000;
  const delay = base + Math.floor(Math.random() * 1000);
  const timer = setTimeout(() => {
    botTimers.delete(gameId);
    void mutateDdz(io, gameId, async (s) => {
      await botActLocked(io, s);
    }).catch((err) => console.error("[ddz] bot act failed", gameId, err));
  }, delay);
  botTimers.set(gameId, { timer, key });
}

export async function mutateDdz<T>(
  io: Server,
  gameId: string,
  fn: (state: DdzState) => Promise<T | void>
): Promise<MutateResult<T>> {
  return withDdzLock(gameId, async () => {
    const state = await loadDdzState(gameId);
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
): Promise<MutateResult<void>> {
  return mutateDdz(io, gameId, async (state) => {
    if (state.status === "finished") return;
    const existing = state.players.find((p) => p.userId === player.uid);
    if (existing) {
      existing.online = true;
    } else {
      state.players.push({ userId: player.uid, name: player.name, avatarUrl: player.avatarUrl, online: true, seat: null });
    }
    await refreshBalances(state, state.players.map((p) => p.userId).slice(0, 20));
    await saveDdzState(state);
    broadcastState(io, state);
  });
}

// 用户在别的局有座位时, 自动离开旧局: lobby 让座, 牌局离线托管
async function forceLeaveOtherGame(io: Server, otherGameId: string, uid: string): Promise<void> {
  await mutateDdz(io, otherGameId, async (state) => {
    const p = state.players.find((x) => x.userId === uid);
    if (!p) return;
    if (state.status === "lobby") {
      if (p.seat !== null) p.seat = null;
    } else if (state.status === "bidding" || state.status === "playing") {
      p.online = false;
      if (p.seat !== null) {
        state.trustee[uid] = true;
        if (state.status === "playing" && state.turnSeat === p.seat) {
          await trusteePlayLocked(io, state);
          return; // trusteePlayLocked 内部已保存+广播
        }
      }
    } else {
      return;
    }
    await saveDdzState(state);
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
    await forceLeaveOtherGame(io, prev, uid).catch((err) => console.error("[ddz] force leave failed", prev, err));
  }
  return mutateDdz(io, gameId, async (state) => {
    if (state.status !== "lobby") throw new HandlerError("游戏已开始，只能旁观");
    if (typeof seat !== "number" || seat < 0 || seat > 2 || !Number.isInteger(seat)) throw new HandlerError("无效座位");
    if (playerAtSeat(state, seat)) throw new HandlerError("该座位已被占用");
    const me = state.players.find((p) => p.userId === uid);
    if (!me) throw new HandlerError("请先加入游戏");
    if (me.seat !== null) throw new HandlerError("你已有座位");

    const infos = await fetchBalances([uid]);
    if (infos.length === 0) throw new HandlerError("无法获取欢乐豆余额，请稍后重试");
    const balance = infos[0].balance;
    state.balances[uid] = balance;
    state.reliefRemaining[uid] = infos[0].reliefRemaining;
    if (balance < MIN_SEAT_BALANCE) throw new HandlerError(`欢乐豆不足 ${MIN_SEAT_BALANCE}，无法入座`);

    me.seat = seat;
    await saveSeatedGame(uid, gameId);
    await saveDdzState(state);
    broadcastState(io, state);
  });
}

export async function handleLeaveSeat(io: Server, gameId: string, uid: string): Promise<MutateResult<void>> {
  return mutateDdz(io, gameId, async (state) => {
    if (state.status !== "lobby") throw new HandlerError("游戏已开始");
    const me = state.players.find((p) => p.userId === uid);
    if (!me || me.seat === null) return;
    me.seat = null;
    await clearSeatedGame(uid, gameId);
    await saveDdzState(state);
    broadcastState(io, state);
  });
}

export async function handleAddBot(io: Server, gameId: string, uid: string, seat: unknown, level: unknown): Promise<MutateResult<void>> {
  return mutateDdz(io, gameId, async (state) => {
    if (state.starterId !== uid) throw new HandlerError("只有发起人可以添加人机");
    if (state.status !== "lobby") throw new HandlerError("游戏已开始");
    if (typeof seat !== "number" || seat < 0 || seat > 2 || !Number.isInteger(seat)) throw new HandlerError("无效座位");
    if (level !== "simple" && level !== "ai") throw new HandlerError("无效人机难度");
    if (level === "ai" && !aiConfigured()) throw new HandlerError("AI 人机未配置模型，暂不可用");
    if (playerAtSeat(state, seat)) throw new HandlerError("该座位已被占用");
    const botCount = state.players.filter((p) => p.bot).length;
    if (botCount >= MAX_BOTS) throw new HandlerError(`最多添加 ${MAX_BOTS} 个人机`);

    const botUid = `bot:${seat}`;
    const sameLevel = state.players.filter((p) => p.bot === level).length;
    const name = `${level === "ai" ? "AI人机" : "简单人机"}${sameLevel + 1}`;
    state.players.push({ userId: botUid, name, avatarUrl: null, online: true, seat, bot: level as BotLevel });
    state.balances[botUid] = BOT_BALANCE;
    await saveDdzState(state);
    broadcastState(io, state);
  });
}

export async function handleRemoveBot(io: Server, gameId: string, uid: string, seat: unknown): Promise<MutateResult<void>> {
  return mutateDdz(io, gameId, async (state) => {
    if (state.starterId !== uid) throw new HandlerError("只有发起人可以移除人机");
    if (state.status !== "lobby") throw new HandlerError("游戏已开始");
    if (typeof seat !== "number" || seat < 0 || seat > 2 || !Number.isInteger(seat)) throw new HandlerError("无效座位");
    const target = playerAtSeat(state, seat);
    if (!target?.bot) throw new HandlerError("该座位不是人机");
    state.players = state.players.filter((p) => p.userId !== target.userId);
    delete state.balances[target.userId];
    await saveDdzState(state);
    broadcastState(io, state);
  });
}

export async function handleStart(io: Server, gameId: string, uid: string): Promise<MutateResult<void>> {
  return mutateDdz(io, gameId, async (state) => {
    if (state.starterId !== uid) throw new HandlerError("只有发起人可以开始游戏");
    if (state.status !== "lobby") throw new HandlerError("游戏已开始");
    const seated = seatedPlayers(state);
    if (seated.length !== 3 || seated.some((p) => !p.online)) {
      throw new HandlerError("需要 3 名玩家入座且在线");
    }
    if (seated.every((p) => p.bot)) throw new HandlerError("至少需要 1 名真人玩家");
    state.status = "bidding";
    dealIntoState(state);
    if (!state.reportedPlaying) {
      state.reportedPlaying = true;
      void reportToMain({ gameId: state.gameId, status: "playing" });
    }
    await saveDdzState(state);
    broadcastState(io, state);
    for (const p of seated) emitHand(io, state, p.userId);
  });
}

export async function handleBid(io: Server, gameId: string, uid: string, action: unknown): Promise<MutateResult<void>> {
  return mutateDdz(io, gameId, async (state) => {
    if (state.status !== "bidding") throw new HandlerError("当前不在叫地主阶段");
    const mySeat = seatOf(state, uid);
    if (mySeat === null || mySeat !== state.bidSeat) throw new HandlerError("还没轮到你");
    if (action !== "call" && action !== "grab" && action !== "pass") throw new HandlerError("无效操作");
    if (state.candidateSeat === null && action === "grab") throw new HandlerError("还没有人叫地主");
    if (state.bidFinalSeat != null && action === "call") throw new HandlerError("只能抢或不抢");
    resolveBidLocked(io, state, action);
    await saveDdzState(state);
    broadcastState(io, state);
  });
}

export async function handlePlay(io: Server, gameId: string, uid: string, raw: unknown): Promise<MutateResult<void>> {
  return mutateDdz(io, gameId, async (state) => {
    if (state.status !== "playing") throw new HandlerError("当前不能出牌");
    const mySeat = seatOf(state, uid);
    if (mySeat === null || mySeat !== state.turnSeat) throw new HandlerError("还没轮到你");
    if (!Array.isArray(raw) || raw.length === 0 || raw.length > 20 || !raw.every((c) => typeof c === "string")) {
      throw new HandlerError("无效的牌");
    }
    const cards = raw as Card[];
    const hand = state.hands[uid] ?? [];
    if (!hasCards(hand, cards)) throw new HandlerError("你没有这些牌");
    const played = analyze(cards);
    if (!played) throw new HandlerError("牌型不合法");
    const target = effectiveTarget(state);
    if (target && !canBeat(played, target)) throw new HandlerError("牌不够大");
    await applyPlayLocked(io, state, mySeat, cards);
  });
}

export async function handlePass(io: Server, gameId: string, uid: string): Promise<MutateResult<void>> {
  return mutateDdz(io, gameId, async (state) => {
    if (state.status !== "playing") throw new HandlerError("当前不能操作");
    const mySeat = seatOf(state, uid);
    if (mySeat === null || mySeat !== state.turnSeat) throw new HandlerError("还没轮到你");
    if (freeTurn(state)) throw new HandlerError("你必须出牌");
    await applyPlayLocked(io, state, mySeat, null);
  });
}

export async function handleHint(io: Server, gameId: string, uid: string): Promise<MutateResult<{ cards: Card[] | null }>> {
  return mutateDdz(io, gameId, async (state) => {
    if (state.status !== "playing") throw new HandlerError("当前不能出牌");
    const mySeat = seatOf(state, uid);
    if (mySeat === null) throw new HandlerError("旁观者无法提示");
    if (mySeat !== state.turnSeat) return { cards: null };
    const target = effectiveTarget(state);
    if (!target) return { cards: null };
    return { cards: findBeat(state.hands[uid] ?? [], target) };
  });
}

export async function handleTrustee(io: Server, gameId: string, uid: string, on: unknown): Promise<MutateResult<void>> {
  return mutateDdz(io, gameId, async (state) => {
    if (state.status !== "playing" && state.status !== "bidding") return;
    const me = state.players.find((p) => p.userId === uid);
    if (!me || me.seat === null) throw new HandlerError("旁观者无法托管");
    state.trustee[uid] = on === true;
    await saveDdzState(state);
    broadcastState(io, state);
    if (state.status === "playing" && state.trustee[uid] && state.turnSeat === me.seat) {
      await trusteePlayLocked(io, state);
    }
  });
}

export async function handleRelief(io: Server, gameId: string, uid: string): Promise<MutateResult<{ balance?: number; reliefRemaining?: number }>> {
  return mutateDdz(io, gameId, async (state) => {
    const result = await claimRelief(uid);
    if (!result.ok) throw new HandlerError(result.error ?? "领取失败");
    state.balances[uid] = result.balance ?? state.balances[uid];
    state.reliefRemaining[uid] = result.reliefRemaining ?? 0;
    await saveDdzState(state);
    broadcastState(io, state);
    return { balance: result.balance, reliefRemaining: result.reliefRemaining };
  });
}

export async function handleDisconnect(io: Server, gameId: string, uid: string): Promise<void> {
  await mutateDdz(io, gameId, async (state) => {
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
        await deleteDdzState(gameId);
        void reportToMain({ gameId, status: "cancelled" });
        return;
      }
    } else if (state.status === "bidding" || state.status === "playing") {
      if (!anyOnline) {
        // 全员离线: 直接结束, 不动欢乐豆
        state.status = "finished";
        state.settle = null;
        state.winner = null;
        for (const p of seatedPlayers(state)) {
          if (!p.bot) await clearSeatedGame(p.userId, gameId);
        }
        await saveDdzState(state);
        void reportToMain({ gameId, status: "cancelled" });
        return;
      }
      if (player.seat !== null) {
        state.trustee[uid] = true;
        if (state.status === "playing" && state.turnSeat === player.seat) {
          await trusteePlayLocked(io, state);
          return;
        }
      }
    }
    await saveDdzState(state);
    broadcastState(io, state);
  });
}

export async function handlePing(io: Server, gameId: string): Promise<void> {
  await mutateDdz(io, gameId, async () => {});
}
