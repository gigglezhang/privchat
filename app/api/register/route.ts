import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/db";

const schema = z.object({
  name: z.string().min(1).max(50),
  email: z.string().email(),
  password: z.string().min(6).max(100),
});

async function generateUsername(email: string) {
  const base = email
    .split("@")[0]
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 14) || "user";
  for (let i = 0; i < 5; i++) {
    const candidate = `${base}_${randomBytes(3).toString("hex")}`;
    const exists = await prisma.user.findUnique({ where: { username: candidate } });
    if (!exists) return candidate;
  }
  return `${base}_${randomBytes(6).toString("hex")}`;
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "参数不合法" }, { status: 400 });
  }

  const { name, email, password } = parsed.data;
  const normalized = email.toLowerCase().trim();

  const exists = await prisma.user.findUnique({ where: { email: normalized } });
  if (exists) {
    return NextResponse.json({ error: "该邮箱已被注册" }, { status: 409 });
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const username = await generateUsername(normalized);
  const user = await prisma.user.create({
    data: { name, email: normalized, passwordHash, username },
    select: { id: true, name: true, email: true },
  });

  return NextResponse.json({ user }, { status: 201 });
}
