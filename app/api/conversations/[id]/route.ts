import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { getIo } from "@/lib/socket-server";

const stateSchema = z
  .object({
    closed: z.boolean().optional(),
    folded: z.boolean().optional(),
    pinned: z.boolean().optional(),
  })
  .refine((value) => value.closed !== undefined || value.folded !== undefined || value.pinned !== undefined, {
    message: "没有要更新的状态",
  });

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const userId = session.user.id;
  const { id: conversationId } = await params;

  const parsed = stateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "参数不合法" }, { status: 400 });

  const member = await prisma.conversationMember.findUnique({
    where: { conversationId_userId: { conversationId, userId } },
  });
  if (!member) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const now = new Date();
  const data: { closedAt?: Date | null; foldedAt?: Date | null; pinnedAt?: Date | null; lastReadAt?: Date } = {};
  if (parsed.data.closed !== undefined) {
    data.closedAt = parsed.data.closed ? now : null;
    if (parsed.data.closed) data.lastReadAt = now;
  }
  if (parsed.data.folded !== undefined) {
    data.foldedAt = parsed.data.folded ? now : null;
    if (parsed.data.folded) data.pinnedAt = null;
  }
  if (parsed.data.pinned !== undefined) {
    data.pinnedAt = parsed.data.pinned ? now : null;
    if (parsed.data.pinned) data.foldedAt = null;
  }

  const updated = await prisma.conversationMember.update({
    where: { conversationId_userId: { conversationId, userId } },
    data,
    select: { closedAt: true, foldedAt: true, pinnedAt: true },
  });
  const state = { conversationId, ...updated };
  getIo()?.to(`user:${userId}`).emit("conv:state", state);

  return NextResponse.json({ state });
}
