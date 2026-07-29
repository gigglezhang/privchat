import { NextResponse } from "next/server";
import { z } from "zod";
import { timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/db";
import { getIo } from "@/lib/socket-server";
import type { GameCardContent } from "@/lib/types";

const resultSchema = z.object({
  gameId: z.string().min(1),
  status: z.enum(["playing", "finished", "cancelled"]),
  answer: z.string().max(50).optional(),
  scores: z
    .array(
      z.object({
        userId: z.string(),
        name: z.string(),
        avatarUrl: z.string().nullable(),
        score: z.number().int(),
      })
    )
    .max(20)
    .optional(),
  rounds: z.number().int().min(0).optional(),
  multiplier: z.number().int().min(0).optional(),
  landlordId: z.string().optional(),
  landlordName: z.string().max(50).optional(),
});

function checkSecret(req: Request): boolean {
  const expected = process.env.GAME_INTERNAL_SECRET;
  if (!expected) return false;
  const got = req.headers.get("x-internal-secret") ?? "";
  const a = Buffer.from(got);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  if (!checkSecret(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = resultSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "参数不合法" }, { status: 400 });
  const { gameId, status, answer, scores, rounds, multiplier, landlordId, landlordName } = parsed.data;

  const msg = await prisma.message.findUnique({ where: { id: gameId } });
  if (!msg || msg.type !== "game") return NextResponse.json({ error: "游戏不存在" }, { status: 404 });

  let card: GameCardContent | null = null;
  try {
    card = JSON.parse(msg.content) as GameCardContent;
  } catch {}
  if (!card) return NextResponse.json({ error: "游戏数据损坏" }, { status: 500 });

  const next: GameCardContent = {
    ...card,
    status,
    updatedAt: new Date().toISOString(),
    ...(answer !== undefined ? { answer } : {}),
    ...(scores ? { scores } : {}),
    ...(rounds !== undefined ? { rounds } : {}),
    ...(multiplier !== undefined ? { multiplier } : {}),
    ...(landlordId !== undefined ? { landlordId } : {}),
    ...(landlordName !== undefined ? { landlordName } : {}),
  };

  const content = JSON.stringify(next);
  const copies = await prisma.message.findMany({
    where: { gameId, recalledAt: null },
    select: { id: true, conversationId: true },
  });
  await prisma.message.updateMany({
    where: { gameId, recalledAt: null },
    data: { content },
  });

  const io = getIo();
  for (const copy of copies.length > 0 ? copies : [{ id: msg.id, conversationId: msg.conversationId }]) {
    io?.to(`conv:${copy.conversationId}`).emit("message:edited", {
      messageId: copy.id,
      conversationId: copy.conversationId,
      content,
      editedAt: null,
    });
  }
  return NextResponse.json({ ok: true });
}
