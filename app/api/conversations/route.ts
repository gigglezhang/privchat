import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const userId = session.user.id;

  const memberships = await prisma.conversationMember.findMany({
    where: { userId },
    include: {
      conversation: {
        include: {
          members: { include: { user: { select: { id: true, name: true, email: true, avatarUrl: true, lastSeenAt: true } } } },
          messages: {
            orderBy: { createdAt: "desc" },
            take: 1,
            include: {
              sender: { select: { id: true, name: true } },
              attachments: true,
            },
          },
        },
      },
    },
    orderBy: { conversation: { updatedAt: "desc" } },
  });

  const conversations = await Promise.all(
    memberships.map(async (m) => {
      const c = m.conversation;
      const unreadCount = await prisma.message.count({
        where: {
          conversationId: c.id,
          createdAt: { gt: m.lastReadAt },
          senderId: { not: userId },
          recalledAt: null,
        },
      });
      const peer = c.type === "dm" ? c.members.find((mm) => mm.userId !== userId)?.user ?? null : null;
      return {
        id: c.id,
        type: c.type,
        name: c.type === "group" ? c.name : peer?.name ?? "未知用户",
        avatarUrl: c.type === "group" ? c.avatarUrl : peer?.avatarUrl ?? null,
        peer,
        members: c.members.map((mm) => ({
          userId: mm.userId,
          role: mm.role,
          lastReadAt: mm.lastReadAt,
          user: mm.user,
        })),
        lastMessage: c.messages[0] ?? null,
        unreadCount,
        updatedAt: c.updatedAt,
      };
    })
  );

  return NextResponse.json({ conversations });
}

const createSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("dm"), userId: z.string() }),
  z.object({ type: z.literal("group"), name: z.string().min(1).max(50), memberIds: z.array(z.string()).min(1) }),
]);

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const meId = session.user.id;

  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "参数不合法" }, { status: 400 });

  if (parsed.data.type === "dm") {
    const peerId = parsed.data.userId;
    if (peerId === meId) return NextResponse.json({ error: "不能和自己聊天" }, { status: 400 });
    const peer = await prisma.user.findUnique({ where: { id: peerId } });
    if (!peer) return NextResponse.json({ error: "用户不存在" }, { status: 404 });

    const dmKey = [meId, peerId].sort().join(":");
    const existing = await prisma.conversation.findUnique({ where: { dmKey } });
    if (existing) return NextResponse.json({ id: existing.id });

    const conv = await prisma.conversation.create({
      data: {
        type: "dm",
        dmKey,
        members: { create: [{ userId: meId, role: "owner" }, { userId: peerId }] },
      },
    });
    return NextResponse.json({ id: conv.id }, { status: 201 });
  }

  const { name, memberIds } = parsed.data;
  const ids = Array.from(new Set([meId, ...memberIds]));
  const conv = await prisma.conversation.create({
    data: {
      type: "group",
      name,
      createdById: meId,
      members: {
        create: ids.map((id) => ({ userId: id, role: id === meId ? "owner" : "member" })),
      },
    },
  });
  return NextResponse.json({ id: conv.id }, { status: 201 });
}
