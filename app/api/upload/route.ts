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

const ALLOWED_EXACT = new Set([
  "application/pdf",
  "application/zip",
  "application/x-zip-compressed",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/json",
]);

function isAllowedMime(mime: string): boolean {
  if (mime.startsWith("image/") || mime.startsWith("video/") || mime.startsWith("audio/")) return true;
  return ALLOWED_EXACT.has(mime);
}

function sanitizeExt(ext: string | undefined): string {
  const cleaned = (ext ?? "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 10);
  return cleaned || "bin";
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "参数不合法" }, { status: 400 });

  const { fileName, mimeType } = parsed.data;
  if (!isAllowedMime(mimeType)) {
    return NextResponse.json({ error: "不支持的文件类型" }, { status: 400 });
  }
  const ext = sanitizeExt(fileName.includes(".") ? fileName.split(".").pop() : undefined);
  const objectKey = `${session.user.id}/${randomUUID()}.${ext}`;

  const uploadUrl = await getSignedUrl(
    s3Presign,
    new PutObjectCommand({ Bucket: BUCKET, Key: objectKey, ContentType: mimeType }),
    { expiresIn: 300 }
  );

  return NextResponse.json({ uploadUrl, objectKey, url: publicUrl(objectKey) });
}
