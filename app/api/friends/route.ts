import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const userId = session.user.id;

  const friendships = await prisma.friendship.findMany({
    where: {
      status: "accepted",
      OR: [{ requesterId: userId }, { addresseeId: userId }],
    },
    include: {
      requester: { select: { id: true, name: true, email: true, avatarUrl: true, lastSeenAt: true } },
      addressee: { select: { id: true, name: true, email: true, avatarUrl: true, lastSeenAt: true } },
    },
    orderBy: { respondedAt: "desc" },
  });

  const friends = friendships.map((f) => {
    const isRequester = f.requesterId === userId;
    const user = isRequester ? f.addressee : f.requester;
    return { ...user, remark: isRequester ? f.requesterRemark : f.addresseeRemark };
  });
  return NextResponse.json({ friends });
}
