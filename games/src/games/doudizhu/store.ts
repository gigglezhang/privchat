import { redis } from "@/lib/redis";
import { withGameLock } from "@/lib/lock";
import type { DdzState } from "./protocol";

const stateKey = (gameId: string) => `ddz:${gameId}`;

const LOBBY_TTL = 2 * 3600;
const FINISHED_TTL = 600;

export async function loadDdzState(gameId: string): Promise<DdzState | null> {
  const raw = await redis.get(stateKey(gameId));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as DdzState;
  } catch {
    return null;
  }
}

export async function saveDdzState(state: DdzState): Promise<void> {
  state.updatedAt = Date.now();
  const ttl = state.status === "finished" ? FINISHED_TTL : LOBBY_TTL;
  await redis.set(stateKey(state.gameId), JSON.stringify(state), "EX", ttl);
}

export async function deleteDdzState(gameId: string): Promise<void> {
  await redis.del(stateKey(gameId));
}

export async function createDdzState(init: Omit<DdzState, "updatedAt">): Promise<DdzState> {
  const state: DdzState = { ...init, updatedAt: Date.now() };
  await redis.set(stateKey(state.gameId), JSON.stringify(state), "EX", LOBBY_TTL, "NX");
  return state;
}

export function withDdzLock<T>(gameId: string, fn: () => Promise<T>): Promise<T> {
  return withGameLock(`ddz:${gameId}`, fn);
}

const seatedKey = (uid: string) => `ddz:seated:{${uid}}`;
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
