import { createServer } from "node:http";
import { parse } from "node:url";
import next from "next";
import { Server } from "socket.io";
import { decode } from "next-auth/jwt";
import { prisma } from "../lib/db";

const dev = process.env.NODE_ENV !== "production";
const port = parseInt(process.env.PORT ?? "3000", 10);

const app = next({ dev });
const handle = app.getRequestHandler();

const useSecureCookie = (process.env.AUTH_URL ?? "").startsWith("https://");
const COOKIE_NAME = useSecureCookie ? "__Secure-authjs.session-token" : "authjs.session-token";

function parseCookies(header?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx > -1) out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

async function getUserIdFromCookie(cookieHeader?: string): Promise<string | null> {
  const cookies = parseCookies(cookieHeader);
  const raw = cookies[COOKIE_NAME];
  if (!raw) return null;
  try {
    const token = await decode({
      token: raw,
      secret: process.env.AUTH_SECRET!,
      salt: COOKIE_NAME,
    });
    return (token?.id as string) ?? null;
  } catch {
    return null;
  }
}

const onlineUsers = new Map<string, number>(); // userId -> socket count

app.prepare().then(() => {
  const httpServer = createServer((req, res) => {
    handle(req, res, parse(req.url ?? "/", true));
  });

  const io = new Server(httpServer, { path: "/api/socket" });

  io.use(async (socket, next) => {
    const userId = await getUserIdFromCookie(socket.handshake.headers.cookie);
    if (!userId) return next(new Error("unauthorized"));
    socket.data.userId = userId;
    next();
  });

  io.on("connection", async (socket) => {
    const userId = socket.data.userId as string;

    socket.join(`user:${userId}`);
    const memberships = await prisma.conversationMember.findMany({
      where: { userId },
      select: { conversationId: true },
    });
    for (const m of memberships) socket.join(`conv:${m.conversationId}`);

    const count = (onlineUsers.get(userId) ?? 0) + 1;
    onlineUsers.set(userId, count);
    if (count === 1) {
      io.emit("presence:update", { userId, online: true });
    }
    socket.emit("presence:list", Array.from(onlineUsers.keys()));

    socket.on("message:send", async (payload, ack) => {
      try {
        const { conversationId, type = "text", content = "", replyToId, attachments = [] } = payload ?? {};
        if (!conversationId) return ack?.({ error: "missing conversationId" });

        const member = await prisma.conversationMember.findUnique({
          where: { conversationId_userId: { conversationId, userId } },
        });
        if (!member) return ack?.({ error: "not a member" });

        const message = await prisma.message.create({
          data: {
            conversationId,
            senderId: userId,
            type,
            content,
            replyToId: replyToId ?? null,
            attachments: {
              create: attachments.map((a: {
                fileName: string;
                mimeType: string;
                size: number;
                objectKey: string;
                url: string;
                width?: number | null;
                height?: number | null;
                duration?: number | null;
              }) => ({
                fileName: a.fileName,
                mimeType: a.mimeType,
                size: a.size,
                objectKey: a.objectKey,
                url: a.url,
                width: a.width ?? null,
                height: a.height ?? null,
                duration: a.duration ?? null,
              })),
            },
          },
          include: {
            sender: { select: { id: true, name: true, avatarUrl: true } },
            attachments: true,
          },
        });

        await prisma.$transaction([
          prisma.conversation.update({ where: { id: conversationId }, data: { updatedAt: new Date() } }),
          prisma.conversationMember.update({
            where: { conversationId_userId: { conversationId, userId } },
            data: { lastReadAt: new Date() },
          }),
        ]);

        io.to(`conv:${conversationId}`).emit("message:new", message);
        ack?.({ message });
      } catch {
        ack?.({ error: "send failed" });
      }
    });

    socket.on("message:recall", async (payload, ack) => {
      try {
        const { messageId } = payload ?? {};
        const msg = await prisma.message.findUnique({ where: { id: messageId } });
        if (!msg || msg.senderId !== userId || msg.recalledAt) return ack?.({ error: "invalid" });
        if (Date.now() - msg.createdAt.getTime() > 2 * 60 * 1000) {
          return ack?.({ error: "超过 2 分钟无法撤回" });
        }
        await prisma.message.update({
          where: { id: messageId },
          data: { recalledAt: new Date() },
        });
        io.to(`conv:${msg.conversationId}`).emit("message:recalled", { messageId, conversationId: msg.conversationId });
        ack?.({ ok: true });
      } catch {
        ack?.({ error: "recall failed" });
      }
    });

    socket.on("typing", (payload) => {
      const { conversationId, isTyping } = payload ?? {};
      if (!conversationId) return;
      socket.to(`conv:${conversationId}`).emit("typing", { conversationId, userId, isTyping: !!isTyping });
    });

    socket.on("read", async (payload) => {
      const { conversationId } = payload ?? {};
      if (!conversationId) return;
      await prisma.conversationMember.updateMany({
        where: { conversationId, userId },
        data: { lastReadAt: new Date() },
      });
      socket.to(`conv:${conversationId}`).emit("read:update", { conversationId, userId, lastReadAt: new Date().toISOString() });
    });

    socket.on("disconnect", async () => {
      const remaining = (onlineUsers.get(userId) ?? 1) - 1;
      if (remaining <= 0) {
        onlineUsers.delete(userId);
        const lastSeenAt = new Date();
        await prisma.user.update({ where: { id: userId }, data: { lastSeenAt } }).catch(() => {});
        io.emit("presence:update", { userId, online: false, lastSeenAt: lastSeenAt.toISOString() });
      } else {
        onlineUsers.set(userId, remaining);
      }
    });
  });

  httpServer.listen(port, () => {
    console.log(`> Ready on http://localhost:${port}`);
  });
});
