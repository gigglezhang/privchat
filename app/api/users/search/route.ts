import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const userId = session.user.id;

  const q = new URL(req.url).searchParams.get("q")?.trim() ?? "";
  if (!q) return NextResponse.json({ users: [] });

  const users = await prisma.user.findMany({
    where: {
      id: { not: userId },
      OR: [
        { name: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
        { username: { contains: q, mode: "insensitive" } },
      ],
    },
    select: { id: true, name: true, username: true, email: true, avatarUrl: true, lastSeenAt: true },
    take: 20,
  });

  if (users.length === 0) return NextResponse.json({ users: [] });

  const pairKeys = users.map((u) => [userId, u.id].sort().join(":"));
  const friendships = await prisma.friendship.findMany({
    where: { pairKey: { in: pairKeys } },
  });
  const byPair = new Map(friendships.map((f) => [f.pairKey, f]));

  const result = users.map((u) => {
    const f = byPair.get([userId, u.id].sort().join(":"));
    let relation: "none" | "friend" | "pending_sent" | "pending_received" = "none";
    if (f?.status === "accepted") relation = "friend";
    else if (f?.status === "pending") relation = f.requesterId === userId ? "pending_sent" : "pending_received";
    return { ...u, relation, requestId: f?.status === "pending" ? f.id : null };
  });

  return NextResponse.json({ users: result });
}
