import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const userId = session.user.id;
  const { id } = await params;

  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      username: true,
      email: true,
      avatarUrl: true,
      bio: true,
      gender: true,
      birthday: true,
      region: true,
      lastSeenAt: true,
      createdAt: true,
    },
  });
  if (!user) return NextResponse.json({ error: "用户不存在" }, { status: 404 });

  let relation: "none" | "friend" | "pending_sent" | "pending_received" = "none";
  let requestId: string | null = null;
  let remark: string | null = null;

  if (id !== userId) {
    const pairKey = [userId, id].sort().join(":");
    const f = await prisma.friendship.findUnique({ where: { pairKey } });
    if (f?.status === "accepted") {
      relation = "friend";
      remark = f.requesterId === userId ? f.requesterRemark : f.addresseeRemark;
    } else if (f?.status === "pending") {
      relation = f.requesterId === userId ? "pending_sent" : "pending_received";
      requestId = f.id;
    }
  }

  return NextResponse.json({ user: { ...user, relation, requestId, isSelf: id === userId, remark } });
}
