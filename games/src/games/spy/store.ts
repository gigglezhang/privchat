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
