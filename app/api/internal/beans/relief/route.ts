import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import {
  checkInternalSecret,
  dayRange,
  RELIEF_AMOUNT,
  RELIEF_BALANCE_THRESHOLD,
  RELIEF_MAX_PER_DAY,
} from "@/lib/internal-auth";

const schema = z.object({ uid: z.string().min(1) });

function dateKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export async function POST(req: Request) {
  if (!checkInternalSecret(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "参数不合法" }, { status: 400 });
  const { uid } = parsed.data;

  try {
    const result = await prisma.$transaction(async (tx) => {
      const users = await tx.$queryRaw<{ id: string; beans: number }[]>`
        SELECT id, beans FROM "User" WHERE id = ${uid} FOR UPDATE
      `;
      const user = users[0];
      if (!user) return { error: "用户不存在" as const, status: 404 };

      const { start, end } = dayRange();
      const used = await tx.beanTransaction.count({
        where: { userId: uid, reason: "daily_relief", createdAt: { gte: start, lt: end } },
      });
      const remaining = Math.max(0, RELIEF_MAX_PER_DAY - used);
      if (user.beans >= RELIEF_BALANCE_THRESHOLD) {
        return { error: "余额充足，无需低保" as const, status: 400, balance: user.beans, reliefRemaining: 0 };
      }
      if (remaining <= 0) {
        return { error: "今日低保已领完" as const, status: 400, balance: user.beans, reliefRemaining: 0 };
      }

      const n = used + 1;
      const balanceAfter = user.beans + RELIEF_AMOUNT;
      await tx.beanTransaction.create({
        data: {
          userId: uid,
          delta: RELIEF_AMOUNT,
          balanceAfter,
          reason: "daily_relief",
          idempotencyKey: `relief:${uid}:${dateKey()}:${n}`,
        },
      });
      await tx.user.update({ where: { id: uid }, data: { beans: balanceAfter } });
      return { ok: true as const, balance: balanceAfter, reliefRemaining: RELIEF_MAX_PER_DAY - n };
    });

    if ("error" in result) return NextResponse.json({ error: result.error, balance: result.balance, reliefRemaining: result.reliefRemaining }, { status: result.status });
    return NextResponse.json(result);
  } catch (err) {
    console.error("[beans/relief]", err);
    return NextResponse.json({ error: "领取失败" }, { status: 500 });
  }
}
