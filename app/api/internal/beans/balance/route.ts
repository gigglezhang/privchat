import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  checkInternalSecret,
  dayRange,
  RELIEF_BALANCE_THRESHOLD,
  RELIEF_MAX_PER_DAY,
} from "@/lib/internal-auth";

export async function GET(req: Request) {
  if (!checkInternalSecret(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const url = new URL(req.url);
  const uids = (url.searchParams.get("uids") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 20);
  if (uids.length === 0) return NextResponse.json({ error: "参数不合法" }, { status: 400 });

  const users = await prisma.user.findMany({
    where: { id: { in: uids } },
    select: { id: true, beans: true },
  });

  const { start, end } = dayRange();
  const reliefs = await prisma.beanTransaction.groupBy({
    by: ["userId"],
    where: { userId: { in: uids }, reason: "daily_relief", createdAt: { gte: start, lt: end } },
    _count: { _all: true },
  });
  const reliefCount = new Map(reliefs.map((r) => [r.userId, r._count._all]));

  const players = users.map((u) => {
    const used = reliefCount.get(u.id) ?? 0;
    return {
      uid: u.id,
      balance: u.beans,
      reliefRemaining: u.beans < RELIEF_BALANCE_THRESHOLD ? Math.max(0, RELIEF_MAX_PER_DAY - used) : 0,
    };
  });
  return NextResponse.json({ players });
}
