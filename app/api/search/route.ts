import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const userId = session.user.id;

  const q = new URL(req.url).searchParams.get("q")?.trim();
  if (!q) return NextResponse.json({ friends: [], conversations: [], messages: [] });

  const friendships = await prisma.friendship.findMany({
    where: { status: "accepted", OR: [{ requesterId: userId }, { addresseeId: userId }] },
    include: {
      requester: { select: { id: true, name: true, avatarUrl: true } },
      addressee: { select: { id: true, name: true, avatarUrl: true } },
    },
  });
  const friends = friendships
    .map((f) => {
      const user = f.requesterId === userId ? f.addressee : f.requester;
      const remark = f.requesterId === userId ? f.requesterRemark : f.addresseeRemark;
      return { ...user, remark };
    })
    .filter((u) => u.name.toLowerCase().includes(q.toLowerCase()) || u.remark?.toLowerCase().includes(q.toLowerCase()))
    .slice(0, 5);

  const memberships = await prisma.conversationMember.findMany({
    where: { userId, closedAt: null },
    include: {
      conversation: {
        include: {
          members: { include: { user: { select: { id: true, name: true, avatarUrl: true } } } },
        },
      },
    },
  });
  const conversations = memberships
    .map((m) => {
      const conv = m.conversation;
      const peer = conv.members.find((cm) => cm.userId !== userId)?.user ?? null;
      return {
        id: conv.id,
        type: conv.type,
        name: conv.type === "group" ? conv.name : (peer?.name ?? null),
        avatarUrl: conv.type === "group" ? conv.avatarUrl : (peer?.avatarUrl ?? null),
        peerId: conv.type === "dm" ? peer?.id : null,
      };
    })
    .filter((c) => c.name?.toLowerCase().includes(q.toLowerCase()))
    .slice(0, 5);

  const myConvIds = memberships.map((m) => m.conversationId);
  const messages = await prisma.message.findMany({
    where: {
      conversationId: { in: myConvIds },
      type: "text",
      recalledAt: null,
      content: { contains: q, mode: "insensitive" },
    },
    orderBy: { createdAt: "desc" },
    take: 20,
    include: {
      sender: { select: { id: true, name: true, avatarUrl: true } },
      conversation: {
        include: {
          members: { include: { user: { select: { id: true, name: true } } } },
        },
      },
    },
  });
  const messageItems = messages.map((m) => {
    const conv = m.conversation;
    const peer = conv.members.find((cm) => cm.userId !== userId)?.user;
    return {
      id: m.id,
      conversationId: conv.id,
      conversationName: conv.type === "group" ? (conv.name ?? "群聊") : (peer?.name ?? "会话"),
      content: m.content,
      createdAt: m.createdAt,
      sender: m.sender,
    };
  });

  return NextResponse.json({ friends, conversations, messages: messageItems });
}
