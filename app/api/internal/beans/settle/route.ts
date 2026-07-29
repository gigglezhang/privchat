import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { checkInternalSecret } from "@/lib/internal-auth";

const schema = z.object({
  gameId: z.string().min(1),
  deltas: z
    .array(z.object({ uid: z.string().min(1), delta: z.number().int() }))
    .min(1)
    .max(10),
});

type Applied = { uid: string; delta: number; balanceAfter: number };

export async function POST(req: Request) {
  if (!checkInternalSecret(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "参数不合法" }, { status: 400 });
  const { gameId, deltas } = parsed.data;

  const seen = new Set<string>();
  for (const d of deltas) {
    if (seen.has(d.uid)) return NextResponse.json({ error: "uid 重复" }, { status: 400 });
    seen.add(d.uid);
  }

  try {
    const existing = await prisma.beanTransaction.findMany({
      where: { gameId, reason: "game_settle", idempotencyKey: { startsWith: `settle:${gameId}:` } },
      select: { userId: true, delta: true, balanceAfter: true },
    });
    if (existing.length > 0) {
      return NextResponse.json({
        applied: existing.map((e) => ({ uid: e.userId, delta: e.delta, balanceAfter: e.balanceAfter })),
        duplicate: true,
      });
    }

    const applied = await prisma.$transaction(async (tx) => {
      const uids = [...deltas.map((d) => d.uid)].sort();
      const rows = await tx.$queryRaw<{ id: string; beans: number }[]>`
        SELECT id, beans FROM "User" WHERE id = ANY(${uids}::text[]) ORDER BY id FOR UPDATE
      `;
      const balances = new Map(rows.map((r) => [r.id, r.beans]));
      for (const d of deltas) {
        if (!balances.has(d.uid)) throw new Error(`用户不存在: ${d.uid}`);
      }

      const negatives = deltas.filter((d) => d.delta < 0);
      const positives = deltas.filter((d) => d.delta > 0);
      const plannedGain = positives.reduce((s, d) => s + d.delta, 0);

      const out = new Map<string, Applied>();
      let actualPay = 0;
      for (const d of negatives) {
        const bal = balances.get(d.uid)!;
        const pay = Math.min(-d.delta, bal);
        actualPay += pay;
        const balanceAfter = bal - pay;
        balances.set(d.uid, balanceAfter);
        out.set(d.uid, { uid: d.uid, delta: -pay, balanceAfter });
      }

      // 有负 delta 时正 delta 从实收池等比分配(豆守恒); 无负 delta(人机局真人纯赢)时按原值发放
      const pool = negatives.length === 0 ? plannedGain : Math.min(actualPay, plannedGain);
      const scale = plannedGain > 0 ? pool / plannedGain : 1;
      let distributed = 0;
      const gains: { uid: string; gain: number }[] = positives.map((d, i) => {
        const isLast = i === positives.length - 1;
        const gain = isLast ? pool - distributed : Math.floor(d.delta * scale);
        distributed += gain;
        return { uid: d.uid, gain };
      });
      for (const g of gains) {
        const bal = balances.get(g.uid)!;
        const balanceAfter = bal + g.gain;
        balances.set(g.uid, balanceAfter);
        out.set(g.uid, { uid: g.uid, delta: g.gain, balanceAfter });
      }

      for (const d of deltas) {
        if (d.delta === 0 && !out.has(d.uid)) {
          out.set(d.uid, { uid: d.uid, delta: 0, balanceAfter: balances.get(d.uid)! });
        }
      }

      for (const a of out.values()) {
        await tx.beanTransaction.create({
          data: {
            userId: a.uid,
            delta: a.delta,
            balanceAfter: a.balanceAfter,
            reason: "game_settle",
            gameId,
            idempotencyKey: `settle:${gameId}:${a.uid}`,
          },
        });
        if (a.delta !== 0) {
          await tx.user.update({ where: { id: a.uid }, data: { beans: a.balanceAfter } });
        }
      }
      return [...out.values()];
    });

    return NextResponse.json({ applied });
  } catch (err) {
    console.error("[beans/settle]", err);
    const message = err instanceof Error && err.message.startsWith("用户不存在") ? err.message : "结算失败";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
