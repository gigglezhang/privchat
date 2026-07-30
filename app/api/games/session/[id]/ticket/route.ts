import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { issueGameTicket } from "@/lib/game-ticket";
import type { GameCardContent } from "@/lib/types";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const userId = session.user.id;
  const { id: gameId } = await params;

  const msg = await prisma.message.findUnique({ where: { id: gameId } });
  if (!msg || msg.type !== "game" || msg.recalledAt) {
    return NextResponse.json({ error: "游戏不存在" }, { status: 404 });
  }

  const cards = await prisma.message.findMany({
    where: { gameId, recalledAt: null },
    select: { conversationId: true },
  });
  const convIds = [...new Set(cards.map((c) => c.conversationId))];
  const member = convIds.length
    ? await prisma.conversationMember.findFirst({
        where: { userId, conversationId: { in: convIds } },
      })
    : null;
  if (!member) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  let card: GameCardContent | null = null;
  try {
    card = JSON.parse(msg.content) as GameCardContent;
  } catch {}
  if (!card) return NextResponse.json({ error: "游戏数据损坏" }, { status: 500 });
  if (card.status === "finished" || card.status === "cancelled") {
    return NextResponse.json({ error: "游戏已结束" }, { status: 400 });
  }

  const me = await prisma.user.findUnique({
    where: { id: userId },
    select: { name: true, avatarUrl: true },
  });
  if (!me) return NextResponse.json({ error: "用户不存在" }, { status: 404 });

  const ticket = issueGameTicket({
    uid: userId,
    cid: msg.conversationId,
    gameId,
    sid: card.starterId,
    gameType: card.gameType,
    name: me.name,
    avatarUrl: me.avatarUrl,
  });

  const base = (process.env.NEXT_PUBLIC_GAMES_URL ?? "/games").replace(/\/$/, "");
  const path = card.gameType === "doudizhu" ? "/doudizhu" : card.gameType === "spy" ? "/spy" : "/draw-guess";
  return NextResponse.json({ url: `${base}${path}?ticket=${encodeURIComponent(ticket)}` });
}
