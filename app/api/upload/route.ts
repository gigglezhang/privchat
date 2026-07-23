import { NextResponse } from "next/server";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { auth } from "@/auth";
import { s3Presign, BUCKET, publicUrl } from "@/lib/s3";

const schema = z.object({
  fileName: z.string().min(1).max(255),
  mimeType: z.string().min(1).max(100),
  size: z.number().int().positive().max(50 * 1024 * 1024),
});

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "参数不合法" }, { status: 400 });

  const { fileName, mimeType } = parsed.data;
  const ext = fileName.includes(".") ? fileName.split(".").pop() : "bin";
  const objectKey = `${session.user.id}/${randomUUID()}.${ext}`;

  const uploadUrl = await getSignedUrl(
    s3Presign,
    new PutObjectCommand({ Bucket: BUCKET, Key: objectKey, ContentType: mimeType }),
    { expiresIn: 300 }
  );

  return NextResponse.json({ uploadUrl, objectKey, url: publicUrl(objectKey) });
}
