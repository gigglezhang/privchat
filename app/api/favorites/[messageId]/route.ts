import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";

export async function DELETE(_req: Request, { params }: { params: Promise<{ messageId: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { messageId } = await params;
  await prisma.favorite.deleteMany({
    where: { userId: session.user.id, messageId },
  });
  return NextResponse.json({ ok: true });
}
