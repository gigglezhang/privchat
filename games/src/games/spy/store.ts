import { redis } from "@/lib/redis";
import { withGameLock } from "@/lib/lock";
import type { SpyState } from "./protocol";

const stateKey = (gameId: string) => `spy:${gameId}`;

const LOBBY_TTL = 2 * 3600;
const FINISHED_TTL = 600;

export async function loadSpyState(gameId: string): Promise<SpyState | null> {
  const raw = await redis.get(stateKey(gameId));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as SpyState;
  } catch {
    return null;
  }
}

export async function saveSpyState(state: SpyState): Promise<void> {
  state.updatedAt = Date.now();
  const ttl = state.status === "finished" ? FINISHED_TTL : LOBBY_TTL;
  await redis.set(stateKey(state.gameId), JSON.stringify(state), "EX", ttl);
}

export async function deleteSpyState(gameId: string): Promise<void> {
  await redis.del(stateKey(gameId));
}

export async function createSpyState(init: Omit<SpyState, "updatedAt">): Promise<SpyState> {
  const state: SpyState = { ...init, updatedAt: Date.now() };
  await redis.set(stateKey(state.gameId), JSON.stringify(state), "EX", LOBBY_TTL, "NX");
  return state;
}

export function withSpyLock<T>(gameId: string, fn: () => Promise<T>): Promise<T> {
  return withGameLock(`spy:${gameId}`, fn);
}

const seatedKey = (uid: string) => `spy:seated:{${uid}}`;
const SEATED_TTL = 3 * 3600;

export async function loadSeatedGame(uid: string): Promise<string | null> {
  return redis.get(seatedKey(uid));
}

export async function saveSeatedGame(uid: string, gameId: string): Promise<void> {
  await redis.set(seatedKey(uid), gameId, "EX", SEATED_TTL);
}

export async function clearSeatedGame(uid: string, gameId: string): Promise<void> {
  if ((await redis.get(seatedKey(uid))) === gameId) await redis.del(seatedKey(uid));
}

const RECENT_WORDS_KEY = "spy:recent-words";
const RECENT_WORDS_MAX = 30;

export const recentWordKey = (civilian: string, undercover: string): string => [civilian, undercover].sort().join("|");

export async function loadRecentWords(): Promise<string[]> {
  return redis.lrange(RECENT_WORDS_KEY, 0, RECENT_WORDS_MAX - 1);
}

export async function pushRecentWord(civilian: string, undercover: string): Promise<void> {
  const key = recentWordKey(civilian, undercover);
  await redis.lrem(RECENT_WORDS_KEY, 0, key);
  await redis.lpush(RECENT_WORDS_KEY, key);
  await redis.ltrim(RECENT_WORDS_KEY, 0, RECENT_WORDS_MAX - 1);
}

export async function clearRecentWords(): Promise<void> {
  await redis.del(RECENT_WORDS_KEY);
}
