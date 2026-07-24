import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";

const patchSchema = z.object({
  remark: z.string().trim().max(30, "备注最多 30 字").nullable(),
});

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const userId = session.user.id;
  const { id: friendId } = await params;

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "参数不合法" }, { status: 400 });
  }

  const pairKey = [userId, friendId].sort().join(":");
  const friendship = await prisma.friendship.findUnique({ where: { pairKey } });
  if (!friendship || friendship.status !== "accepted") {
    return NextResponse.json({ error: "对方不是你的好友" }, { status: 403 });
  }

  const remark = parsed.data.remark || null;
  const data =
    friendship.requesterId === userId ? { requesterRemark: remark } : { addresseeRemark: remark };
  await prisma.friendship.update({ where: { id: friendship.id }, data });

  return NextResponse.json({ ok: true, remark });
}
