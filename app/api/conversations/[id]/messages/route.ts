import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";

const PAGE_SIZE = 30;

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id: conversationId } = await params;

  const member = await prisma.conversationMember.findUnique({
    where: { conversationId_userId: { conversationId, userId: session.user.id } },
  });
  if (!member) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const url = new URL(req.url);
  const cursor = url.searchParams.get("cursor");
  const q = url.searchParams.get("q")?.trim();

  const where: Prisma.MessageWhereInput = { conversationId };
  if (q) {
    where.AND = [
      { type: "text" },
      { recalledAt: null },
      { content: { contains: q, mode: "insensitive" } },
    ];
  }

  const messages = await prisma.message.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: PAGE_SIZE + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    include: {
      sender: { select: { id: true, name: true, avatarUrl: true } },
      attachments: true,
      reactions: { select: { emoji: true, userId: true } },
      replyTo: {
        select: {
          id: true,
          content: true,
          type: true,
          recalledAt: true,
          sender: { select: { name: true } },
        },
      },
    },
  });

  const hasMore = messages.length > PAGE_SIZE;
  const page = hasMore ? messages.slice(0, PAGE_SIZE) : messages;
  const oldestId = page[page.length - 1].id;

  return NextResponse.json({
    messages: page.reverse(),
    nextCursor: hasMore ? oldestId : null,
  });
}
