import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyGameToken, issueGameSession } from "@/lib/ticket";
import { createState } from "@/lib/store";

const schema = z.object({ ticket: z.string().min(10) });

const SESSION_TTL_MS = 6 * 3600 * 1000;

export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "参数不合法" }, { status: 400 });

  const ticket = verifyGameToken(parsed.data.ticket);
  if (!ticket) return NextResponse.json({ error: "票据无效或已过期" }, { status: 401 });

  await createState({
    gameId: ticket.gameId,
    conversationId: ticket.cid,
    starterId: ticket.sid,
    status: "lobby",
    players: [],
    totalRounds: 0,
    round: null,
    words: [],
    stats: {},
    reportedPlaying: false,
  });

  const sessionToken = issueGameSession(
    {
      uid: ticket.uid,
      cid: ticket.cid,
      gameId: ticket.gameId,
      sid: ticket.sid,
      name: ticket.name,
      avatarUrl: ticket.avatarUrl,
    },
    SESSION_TTL_MS
  );

  const secure = req.url.startsWith("https://");
  const res = NextResponse.json({
    ok: true,
    me: { userId: ticket.uid, name: ticket.name, avatarUrl: ticket.avatarUrl },
  });
  res.headers.set(
    "Set-Cookie",
    `game_session=${sessionToken}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}${secure ? "; Secure" : ""}`
  );
  return res;
}
