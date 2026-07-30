import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { getIo } from "@/lib/socket-server";
import type { GameCardContent } from "@/lib/types";

const createSchema = z.object({
  conversationId: z.string().min(1),
  gameType: z.enum(["draw-guess", "doudizhu", "spy"]),
});

const messageInclude = {
  sender: { select: { id: true, name: true, avatarUrl: true } },
  attachments: true,
  reactions: { select: { emoji: true, userId: true } },
};

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const userId = session.user.id;

  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "参数不合法" }, { status: 400 });
  const { conversationId, gameType } = parsed.data;

  const member = await prisma.conversationMember.findUnique({
    where: { conversationId_userId: { conversationId, userId } },
  });
  if (!member) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const me = await prisma.user.findUnique({
    where: { id: userId },
    select: { name: true },
  });
  if (!me) return NextResponse.json({ error: "用户不存在" }, { status: 404 });

  const card: GameCardContent = {
    gameId: "pending",
    gameType,
    status: "waiting",
    starterId: userId,
    starterName: me.name,
    updatedAt: new Date().toISOString(),
  };

  const created = await prisma.message.create({
    data: { conversationId, senderId: userId, type: "game", content: JSON.stringify(card) },
    include: messageInclude,
  });

  const message = await prisma.message.update({
    where: { id: created.id },
    data: {
      content: JSON.stringify({ ...card, gameId: created.id } satisfies GameCardContent),
      gameId: created.id,
    },
    include: messageInclude,
  });

  await prisma.$transaction([
    prisma.conversation.update({ where: { id: conversationId }, data: { updatedAt: new Date() } }),
    prisma.conversationMember.update({
      where: { conversationId_userId: { conversationId, userId } },
      data: { lastReadAt: new Date() },
    }),
  ]);

  const closedMembers = await prisma.conversationMember.findMany({
    where: { conversationId, closedAt: { lte: message.createdAt } },
    select: { userId: true, foldedAt: true, pinnedAt: true },
  });
  if (closedMembers.length > 0) {
    await prisma.conversationMember.updateMany({
      where: { conversationId, closedAt: { lte: message.createdAt } },
      data: { closedAt: null },
    });
    const io = getIo();
    for (const m of closedMembers) {
      io?.to(`user:${m.userId}`).emit("conv:state", {
        conversationId,
        closedAt: null,
        foldedAt: m.foldedAt,
        pinnedAt: m.pinnedAt,
      });
    }
  }

  getIo()?.to(`conv:${conversationId}`).emit("message:new", message);
  return NextResponse.json({ gameId: message.id }, { status: 201 });
}
