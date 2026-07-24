import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { getIo } from "@/lib/socket-server";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const userId = session.user.id;

  const memberships = await prisma.conversationMember.findMany({
    where: { userId, closedAt: null },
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

  const ownedGroupIds = memberships
    .filter((m) => m.conversation.type === "group" && m.role === "owner")
    .map((m) => m.conversationId);
  const [pendingInviteRows, friendships] = await Promise.all([
    ownedGroupIds.length
      ? prisma.groupInvite.findMany({
          where: { conversationId: { in: ownedGroupIds } },
          include: {
            inviter: { select: { id: true, name: true, email: true, avatarUrl: true, lastSeenAt: true } },
            invitee: { select: { id: true, name: true, email: true, avatarUrl: true, lastSeenAt: true } },
          },
          orderBy: { createdAt: "desc" },
        })
      : [],
    prisma.friendship.findMany({
      where: { status: "accepted", OR: [{ requesterId: userId }, { addresseeId: userId }] },
    }),
  ]);
  const remarkByFriendId = new Map(
    friendships.map((f) =>
      f.requesterId === userId
        ? [f.addresseeId, f.requesterRemark] as const
        : [f.requesterId, f.addresseeRemark] as const
    )
  );

  const conversations = await Promise.all(
    memberships.map(async (m) => {
      const c = m.conversation;
      const [unreadCount, mentionCount] = await Promise.all([
        prisma.message.count({
          where: {
            conversationId: c.id,
            createdAt: { gt: m.lastReadAt },
            senderId: { not: userId },
            recalledAt: null,
          },
        }),
        prisma.message.count({
          where: {
            conversationId: c.id,
            createdAt: { gt: m.lastReadAt },
            senderId: { not: userId },
            recalledAt: null,
            mentionIds: { has: userId },
          },
        }),
      ]);
      const peerUser = c.type === "dm" ? c.members.find((mm) => mm.userId !== userId)?.user ?? null : null;
      const peerRemark = peerUser ? remarkByFriendId.get(peerUser.id) ?? null : null;
      const peer = peerUser ? { ...peerUser, remark: peerRemark } : null;
      return {
        id: c.id,
        type: c.type,
        name: c.type === "group" ? c.name : peerRemark ?? peerUser?.name ?? "未知用户",
        avatarUrl: c.type === "group" ? c.avatarUrl : peer?.avatarUrl ?? null,
        announcement: c.announcement,
        peer,
        members: c.members.map((mm) => ({
          userId: mm.userId,
          role: mm.role,
          lastReadAt: mm.lastReadAt,
          user: mm.user,
        })),
        lastMessage: c.messages[0] ?? null,
        unreadCount,
        hasMention: mentionCount > 0,
        closedAt: m.closedAt,
        foldedAt: m.foldedAt,
        pinnedAt: m.pinnedAt,
        pendingInvites:
          c.type === "group" && m.role === "owner"
            ? pendingInviteRows
                .filter((inv) => inv.conversationId === c.id)
                .map((inv) => ({ id: inv.id, inviter: inv.inviter, invitee: inv.invitee, createdAt: inv.createdAt }))
            : undefined,
        updatedAt: c.updatedAt,
      };
    })
  );

  const pinned = conversations.filter((c) => c.pinnedAt);
  const unpinned = conversations.filter((c) => !c.pinnedAt);
  return NextResponse.json({ conversations: [...pinned, ...unpinned] });
}

const createSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("dm"), userId: z.string() }),
  z.object({ type: z.literal("group"), name: z.string().min(1).max(50), memberIds: z.array(z.string()).min(1) }),
]);

function notifyConversationCreated(memberIds: string[], conversationId: string) {
  const io = getIo();
  if (!io) return;
  for (const memberId of memberIds) {
    io.in(`user:${memberId}`).socketsJoin(`conv:${conversationId}`);
    io.to(`user:${memberId}`).emit("conv:added", { conversationId });
  }
}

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
    if (existing) {
      const member = await prisma.conversationMember.update({
        where: { conversationId_userId: { conversationId: existing.id, userId: meId } },
        data: { closedAt: null },
        select: { closedAt: true, foldedAt: true, pinnedAt: true },
      });
      getIo()?.to(`user:${meId}`).emit("conv:state", { conversationId: existing.id, ...member });
      return NextResponse.json({ id: existing.id });
    }

    const friendship = await prisma.friendship.findUnique({ where: { pairKey: dmKey } });
    if (!friendship || friendship.status !== "accepted") {
      return NextResponse.json({ error: "对方还不是你的好友" }, { status: 403 });
    }

    const conv = await prisma.conversation.create({
      data: {
        type: "dm",
        dmKey,
        members: { create: [{ userId: meId, role: "owner" }, { userId: peerId }] },
      },
    });
    notifyConversationCreated([meId, peerId], conv.id);
    return NextResponse.json({ id: conv.id }, { status: 201 });
  }

  const { name, memberIds } = parsed.data;
  const ids = Array.from(new Set([meId, ...memberIds]));
  const others = ids.filter((id) => id !== meId);
  const pairKeys = others.map((id) => [meId, id].sort().join(":"));
  const friendships = await prisma.friendship.findMany({
    where: { pairKey: { in: pairKeys }, status: "accepted" },
    select: { pairKey: true },
  });
  if (friendships.length !== pairKeys.length) {
    return NextResponse.json({ error: "只能把好友拉进群聊" }, { status: 403 });
  }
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
  notifyConversationCreated(ids, conv.id);
  return NextResponse.json({ id: conv.id }, { status: 201 });
}
