import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";

const userSelect = { id: true, name: true, email: true, avatarUrl: true, lastSeenAt: true } as const;

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const userId = session.user.id;

  const [receivedRows, sentRows] = await Promise.all([
    prisma.friendship.findMany({
      where: { addresseeId: userId, status: "pending" },
      include: { requester: { select: userSelect } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.friendship.findMany({
      where: { requesterId: userId, status: "pending" },
      include: { addressee: { select: userSelect } },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const received = receivedRows.map((f) => ({ id: f.id, user: f.requester, createdAt: f.createdAt }));
  const sent = sentRows.map((f) => ({ id: f.id, user: f.addressee, createdAt: f.createdAt }));
  return NextResponse.json({ received, sent });
}
