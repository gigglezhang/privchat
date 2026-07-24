import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";

const profileSelect = {
  id: true,
  name: true,
  username: true,
  email: true,
  avatarUrl: true,
  bio: true,
  gender: true,
  birthday: true,
  region: true,
  lastSeenAt: true,
  createdAt: true,
} as const;

const patchSchema = z.object({
  name: z.string().trim().min(1, "昵称不能为空").max(50, "昵称太长").optional(),
  username: z
    .string()
    .trim()
    .min(3, "用户名至少 3 个字符")
    .max(20, "用户名最多 20 个字符")
    .regex(/^[a-zA-Z0-9_]+$/, "用户名只能包含字母、数字、下划线")
    .optional(),
  bio: z.string().trim().max(200, "签名最多 200 字").nullable().optional(),
  gender: z.enum(["male", "female", "secret"]).nullable().optional(),
  birthday: z.string().nullable().optional(),
  region: z.string().trim().max(50, "地区最多 50 字").nullable().optional(),
  avatarUrl: z.url().nullable().optional(),
});

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const user = await prisma.user.findUnique({ where: { id: session.user.id }, select: profileSelect });
  if (!user) return NextResponse.json({ error: "用户不存在" }, { status: 404 });

  return NextResponse.json({ user });
}

export async function PATCH(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const userId = session.user.id;

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "参数不合法" }, { status: 400 });
  }

  const { name, username, bio, gender, birthday, region, avatarUrl } = parsed.data;
  const data: Record<string, unknown> = {};

  if (name !== undefined) data.name = name;
  if (bio !== undefined) data.bio = bio || null;
  if (gender !== undefined) data.gender = gender;
  if (region !== undefined) data.region = region || null;
  if (avatarUrl !== undefined) data.avatarUrl = avatarUrl;

  if (birthday !== undefined) {
    if (!birthday) {
      data.birthday = null;
    } else {
      const d = new Date(birthday);
      if (Number.isNaN(d.getTime()) || d > new Date()) {
        return NextResponse.json({ error: "生日不合法" }, { status: 400 });
      }
      data.birthday = d;
    }
  }

  if (username !== undefined) {
    const normalized = username.toLowerCase();
    const existing = await prisma.user.findUnique({ where: { username: normalized } });
    if (existing && existing.id !== userId) {
      return NextResponse.json({ error: "该用户名已被占用" }, { status: 409 });
    }
    data.username = normalized;
  }

  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: "没有需要更新的字段" }, { status: 400 });
  }

  const user = await prisma.user.update({ where: { id: userId }, data, select: profileSelect });
  return NextResponse.json({ user });
}
