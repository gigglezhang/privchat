import { timingSafeEqual } from "node:crypto";

export function checkInternalSecret(req: Request): boolean {
  const expected = process.env.GAME_INTERNAL_SECRET;
  if (!expected) return false;
  const got = req.headers.get("x-internal-secret") ?? "";
  const a = Buffer.from(got);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const RELIEF_AMOUNT = 4000;
export const RELIEF_MAX_PER_DAY = 2;
export const RELIEF_BALANCE_THRESHOLD = 1000;

export function dayRange(now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const end = new Date(start.getTime() + 24 * 3600 * 1000);
  return { start, end };
}
