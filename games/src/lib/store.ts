import { redis } from "./redis";
import type { GameState, Stroke } from "./protocol";

const stateKey = (gameId: string) => `game:${gameId}`;
const strokesKey = (gameId: string) => `game:${gameId}:strokes`;

const LOBBY_TTL = 2 * 3600;
const FINISHED_TTL = 600;
const MAX_STROKES = 5000;
const MAX_POINTS_PER_STROKE = 600;

export async function loadState(gameId: string): Promise<GameState | null> {
  const raw = await redis.get(stateKey(gameId));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as GameState;
  } catch {
    return null;
  }
}

export async function saveState(state: GameState): Promise<void> {
  state.updatedAt = Date.now();
  const ttl = state.status === "finished" ? FINISHED_TTL : LOBBY_TTL;
  await redis.set(stateKey(state.gameId), JSON.stringify(state), "EX", ttl);
}

export async function deleteState(gameId: string): Promise<void> {
  await redis.del(stateKey(gameId), strokesKey(gameId));
}

export async function createState(init: Omit<GameState, "updatedAt">): Promise<GameState> {
  const state: GameState = { ...init, updatedAt: Date.now() };
  await redis.set(stateKey(state.gameId), JSON.stringify(state), "EX", LOBBY_TTL, "NX");
  return state;
}

export async function appendStroke(gameId: string, stroke: Stroke): Promise<void> {
  const key = strokesKey(gameId);
  await redis
    .multi()
    .rpush(key, JSON.stringify(stroke))
    .ltrim(key, -MAX_STROKES, -1)
    .expire(key, LOBBY_TTL)
    .exec();
}

export async function loadStrokes(gameId: string): Promise<Stroke[]> {
  const raw = await redis.lrange(strokesKey(gameId), 0, -1);
  const out: Stroke[] = [];
  for (const item of raw) {
    try {
      out.push(JSON.parse(item) as Stroke);
    } catch {}
  }
  return out;
}

export async function clearStrokes(gameId: string): Promise<void> {
  await redis.del(strokesKey(gameId));
}

const queues = new Map<string, Promise<void>>();

export function withGameLock<T>(gameId: string, fn: () => Promise<T>): Promise<T> {
  const prev = queues.get(gameId) ?? Promise.resolve();
  const run = prev.then(fn, fn);
  queues.set(
    gameId,
    run.then(
      () => undefined,
      () => undefined
    )
  );
  return run;
}

export function isValidStroke(raw: unknown): raw is Stroke {
  if (typeof raw !== "object" || raw === null) return false;
  const s = raw as Record<string, unknown>;
  if (s.t === "clear") return true;
  if (s.t !== "pen" && s.t !== "eraser") return false;
  if (typeof s.c !== "string" || !/^#[0-9a-fA-F]{6}$/.test(s.c)) return false;
  if (typeof s.s !== "number" || !(s.s > 0) || s.s > 0.1) return false;
  if (!Array.isArray(s.p) || s.p.length === 0 || s.p.length > MAX_POINTS_PER_STROKE) return false;
  for (const pt of s.p) {
    if (!Array.isArray(pt) || pt.length !== 2) return false;
    const [x, y] = pt as unknown[];
    if (typeof x !== "number" || typeof y !== "number") return false;
    if (x < -0.05 || x > 1.05 || y < -0.05 || y > 1.05) return false;
  }
  return true;
}
