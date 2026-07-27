import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";

const PAGE_SIZE = 20;

const postSchema = z.object({
  messageId: z.string().min(1),
});

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const userId = session.user.id;

  const url = new URL(req.url);
  if (url.searchParams.get("ids") === "1") {
    const rows = await prisma.favorite.findMany({
      where: { userId },
      select: { messageId: true },
    });
    return NextResponse.json({ messageIds: rows.map((r) => r.messageId) });
  }

  const cursor = url.searchParams.get("cursor");

  const favorites = await prisma.favorite.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: PAGE_SIZE + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    include: {
      message: {
        include: {
          sender: { select: { id: true, name: true, avatarUrl: true } },
          attachments: true,
          reactions: { select: { emoji: true, userId: true } },
          conversation: {
            include: {
              members: { include: { user: { select: { id: true, name: true } } } },
            },
          },
        },
      },
    },
  });

  const hasMore = favorites.length > PAGE_SIZE;
  const page = hasMore ? favorites.slice(0, PAGE_SIZE) : favorites;

  const items = page.map((f) => {
    const conv = f.message.conversation;
    const peer = conv.members.find((m) => m.userId !== userId)?.user;
    return {
      id: f.id,
      createdAt: f.createdAt,
      conversationId: conv.id,
      conversationName: conv.type === "group" ? (conv.name ?? "群聊") : (peer?.name ?? "会话"),
      message: { ...f.message, conversation: undefined },
    };
  });

  return NextResponse.json({
    favorites: items,
    nextCursor: hasMore ? page[page.length - 1].id : null,
  });
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const userId = session.user.id;

  const parsed = postSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "参数不合法" }, { status: 400 });

  const msg = await prisma.message.findUnique({ where: { id: parsed.data.messageId } });
  if (!msg || msg.recalledAt || msg.type === "system" || msg.type === "game") {
    return NextResponse.json({ error: "消息不可收藏" }, { status: 400 });
  }
  const member = await prisma.conversationMember.findUnique({
    where: { conversationId_userId: { conversationId: msg.conversationId, userId } },
  });
  if (!member) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const favorite = await prisma.favorite.upsert({
    where: { userId_messageId: { userId, messageId: msg.id } },
    create: { userId, messageId: msg.id },
    update: {},
  });
  return NextResponse.json({ favorite: { id: favorite.id } });
}
