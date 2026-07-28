---
name: snapchat-data-api
description: Prisma 数据模型语义、migration 流程、REST API route 开发模板（auth 校验 + zod + 成员守卫 + cursor 分页）。当用户提到 prisma、schema、migration、数据库、新表、新字段、API、route、分页时使用。
---

# SnapChat 数据层与 API

## 数据模型（prisma/schema.prisma）
- **User**：email 唯一、passwordHash、avatarUrl、lastSeenAt（离线时由 socket disconnect 更新）。
- **Conversation**：`type` = "dm" | "group"；dm 时 `dmKey` = 两个 userId 排序后 `:` 拼接，唯一约束防止重复单聊；群聊有 name/createdById。`updatedAt` 在每次发消息时刷新，用于会话列表排序。
- **ConversationMember**：`@@unique([conversationId, userId])`；`role` = "owner" | "member"；**`lastReadAt` 是已读游标**——未读数 = 该对话中 createdAt > lastReadAt 且非本人发送且未撤回的消息数；已读回执 = 对方的 lastReadAt >= 消息 createdAt。
- **Message**：`type` = "text" | "image" | "file" | "audio"；`recalledAt` 非空即撤回；`replyToId` 自引用（relation 名 "MessageReplies"）；索引 `@@index([conversationId, createdAt])`。
- **Attachment**：挂 messageId，存 objectKey/url/mimeType/size/width/height/duration（音频秒数）。
- **User.beans / BeanTransaction**（欢乐豆）：beans 默认 10000（migration 已回填老用户）；账本 `idempotencyKey @unique`（`settle:{gameId}:{uid}` / `relief:{uid}:{date}:{n}`），写账必须「行锁 SELECT FOR UPDATE + 幂等键」保证不重不丢；改动只在 `app/api/internal/beans/*`（服务间，x-internal-secret），不对最终用户暴露。

## 迁移
```bash
pnpm prisma migrate dev --name <change-name>
```
Prisma 锁定 v6，不要升级。改 schema 后必须 migrate，客户端代码才能用新字段。
**坑**：migrate 后运行中的 dev server 仍是旧 Prisma client（新模型 undefined → 500），`touch server/index.ts` 触发 tsx watch 重启。

## REST API 模板
所有业务 API 在 `app/api/**/route.ts`，固定模式：
```ts
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  // zod 校验输入（POST/带参 GET）
  // 会话相关操作必须做成员守卫：
  const member = await prisma.conversationMember.findUnique({
    where: { conversationId_userId: { conversationId, userId: session.user.id } },
  });
  if (!member) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  // ... 业务逻辑
}
```
- Next.js 16：`params` 是 Promise，要 `const { id } = await params`。
- 会话内资源（消息等）必须过成员守卫，不能仅靠 auth。
- 返回结构统一 `{ <资源名>s: [...] }` 或 `{ error }`。

## 分页约定（cursor）
参考 `app/api/conversations/[id]/messages/route.ts`：
- `PAGE_SIZE = 30`，`orderBy createdAt desc`，`take: PAGE_SIZE + 1`
- 有 cursor 时 `cursor: { id: cursor }, skip: 1`
- 多取的那 1 条判断 hasMore；返回前 `reverse()` 恢复正序
- `nextCursor` = 本页最后一条（最旧一条）的 id，客户端滚动到顶部时带上

## 搜索
会话内消息搜索：同一路由加 `q` 参数，where 条件 `{ type: "text", recalledAt: null, content: { contains: q, mode: "insensitive" } }`。用户搜索：`app/api/users/search/route.ts`（name/email contains，排除自己，take 20）。

## 文件上传
`app/api/upload/route.ts`：zod 校验 fileName/mimeType/size（上限 50MB）→ 生成 `userId/uuid.ext` objectKey → `getSignedUrl`（PutObjectCommand，5 分钟有效）→ 返回 `{ uploadUrl, objectKey, url }`。`lib/s3.ts` 的 `publicUrl()` 生成公开访问 URL（bucket 已设匿名下载）。客户端 PUT 到 uploadUrl 后把 attachment 元数据随 `message:send` 发给 socket 持久化。
