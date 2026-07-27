import { Redis } from "ioredis";

const url = process.env.REDIS_URL ?? "redis://localhost:6379";

const globalForRedis = globalThis as unknown as { gamesRedis?: Redis };

export const redis = globalForRedis.gamesRedis ?? new Redis(url, { maxRetriesPerRequest: 3 });
if (process.env.NODE_ENV !== "production") globalForRedis.gamesRedis = redis;

export function createRedisConnection(): Redis {
  return new Redis(url, { maxRetriesPerRequest: 3 });
}
