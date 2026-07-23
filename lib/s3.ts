import { S3Client } from "@aws-sdk/client-s3";

const credentials = {
  accessKeyId: process.env.S3_ACCESS_KEY!,
  secretAccessKey: process.env.S3_SECRET_KEY!,
};
const region = process.env.S3_REGION ?? "us-east-1";

// 应用内部使用的 client（容器网络内地址，如 http://minio:9000）
export const s3 = new S3Client({
  endpoint: process.env.S3_ENDPOINT,
  region,
  credentials,
  forcePathStyle: true,
});

// 预签名专用 client：endpoint 必须是浏览器可访问的公开地址，
// 因为 SigV4 预签名会把 host 纳入签名，生成的 URL 直接给浏览器用
const PUBLIC_ENDPOINT = process.env.S3_PUBLIC_ENDPOINT ?? process.env.S3_ENDPOINT;

export const s3Presign = new S3Client({
  endpoint: PUBLIC_ENDPOINT,
  region,
  credentials,
  forcePathStyle: true,
});

export const BUCKET = process.env.S3_BUCKET ?? "attachments";

export function publicUrl(objectKey: string) {
  return `${PUBLIC_ENDPOINT}/${BUCKET}/${objectKey}`;
}
