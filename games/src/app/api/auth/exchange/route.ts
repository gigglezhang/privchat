import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyGameToken, issueGameSession } from "@/lib/ticket";
import { createState } from "@/games/draw-guess/store";
import { createDdzState } from "@/games/doudizhu/store";
import { createSpyState } from "@/games/spy/store";

const schema = z.object({ ticket: z.string().min(10) });

const SESSION_TTL_MS = 6 * 3600 * 1000;

export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "参数不合法" }, { status: 400 });

  const ticket = verifyGameToken(parsed.data.ticket);
  if (!ticket) return NextResponse.json({ error: "票据无效或已过期" }, { status: 401 });

  if (ticket.gameType === "doudizhu") {
    await createDdzState({
      gameId: ticket.gameId,
      conversationId: ticket.cid,
      starterId: ticket.sid,
      status: "lobby",
      players: [],
      balances: {},
      reliefRemaining: {},
      hands: {},
      bottom: [],
      landlordSeat: null,
      multiplier: 1,
      bombs: 0,
      playedHands: {},
      bidSeat: 0,
      bidActions: {},
      candidateSeat: null,
      bidFinalSeat: null,
      bidEndsAt: 0,
      turnSeat: 0,
      lastHand: null,
      passCount: 0,
      turnEndsAt: 0,
      lastActions: {},
      history: [],
      trustee: {},
      redealCount: 0,
      settle: null,
      winner: null,
      reportedPlaying: false,
    });
  } else if (ticket.gameType === "spy") {
    await createSpyState({
      gameId: ticket.gameId,
      conversationId: ticket.cid,
      starterId: ticket.sid,
      status: "lobby",
      config: { undercoverCount: 1, hasBlank: false },
      players: [],
      words: null,
      round: 0,
      phase: null,
      turnSeat: 0,
      describes: {},
      votes: {},
      phaseEndsAt: 0,
      eliminatedSeat: null,
      pendingGuessSeat: null,
      tieStreak: 0,
      trustee: {},
      history: [],
      winner: null,
      settle: null,
      reportedPlaying: false,
    });
  } else {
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
  }

  const sessionToken = issueGameSession(
    {
      uid: ticket.uid,
      cid: ticket.cid,
      gameId: ticket.gameId,
      sid: ticket.sid,
      gameType: ticket.gameType ?? "draw-guess",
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
