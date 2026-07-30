import { createHmac, timingSafeEqual } from "node:crypto";

export type GameTicketPayload = {
  uid: string;
  cid: string;
  gameId: string;
  sid: string;
  gameType: "draw-guess" | "doudizhu" | "spy";
  name: string;
  avatarUrl: string | null;
  exp: number;
};

function secret() {
  return process.env.GAME_TICKET_SECRET ?? process.env.AUTH_SECRET ?? "dev-game-secret";
}

function sign(body: string) {
  return createHmac("sha256", secret()).update(body).digest("base64url");
}

export function issueGameTicket(p: Omit<GameTicketPayload, "exp">, ttlMs = 60_000): string {
  const payload: GameTicketPayload = { ...p, exp: Date.now() + ttlMs };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${sign(body)}`;
}

export function verifyGameTicket(ticket: string): GameTicketPayload | null {
  const idx = ticket.lastIndexOf(".");
  if (idx <= 0) return null;
  const body = ticket.slice(0, idx);
  const sig = Buffer.from(ticket.slice(idx + 1));
  const expected = Buffer.from(sign(body));
  if (sig.length !== expected.length || !timingSafeEqual(sig, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString()) as GameTicketPayload;
    if (typeof payload.exp !== "number" || payload.exp < Date.now()) return null;
    if (!payload.uid || !payload.cid || !payload.gameId) return null;
    return payload;
  } catch {
    return null;
  }
}
