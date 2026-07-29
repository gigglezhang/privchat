import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { parse } from "node:url";
import next from "next";
import { Server } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import { decode } from "next-auth/jwt";
import { prisma } from "../lib/db";
import { redis, createRedisConnection } from "../lib/redis";
import { setIo } from "../lib/socket-server";
import type { Prisma } from "@prisma/client";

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

const NODE_ID = randomUUID();
const ONLINE_USERS_KEY = "online_users";
const userConnKey = (userId: string) => `user_conn:${userId}`;

const VALID_MESSAGE_TYPES = new Set(["text", "image", "file", "audio", "video", "merged", "game"]);
const MEDIA_MESSAGE_TYPES = new Set(["image", "file", "audio", "video"]);
const MAX_TEXT_LENGTH = 4000;
const REACTION_EMOJIS = new Set(["👍", "❤️", "😂", "😮", "😢", "🙏"]);

const messageInclude = {
  sender: { select: { id: true, name: true, avatarUrl: true } },
  attachments: true,
  reactions: { select: { emoji: true, userId: true } },
} satisfies Prisma.MessageInclude;

function gameCardLabel(content: string): string {
  try {
    const card = JSON.parse(content) as { gameType?: string };
    if (card.gameType === "doudizhu") return "[斗地主]";
    if (card.gameType === "draw-guess") return "[你画我猜]";
  } catch {}
  return "[游戏]";
}

app.prepare().then(() => {
  const httpServer = createServer((req, res) => {
    handle(req, res, parse(req.url ?? "/", true));
  });

  const io = new Server(httpServer, { path: "/api/socket" });
  io.adapter(createAdapter(createRedisConnection(), createRedisConnection()));
  setIo(io);

  const pendingPresence = new Map<string, { online: boolean; lastSeenAt?: string }>();
  let presenceTimer: NodeJS.Timeout | null = null;

  function broadcastPresence(userId: string, data: { online: boolean; lastSeenAt?: string }) {
    pendingPresence.set(userId, data);
    presenceTimer ??= setTimeout(() => {
      presenceTimer = null;
      const batch = Array.from(pendingPresence);
      pendingPresence.clear();
      for (const [uid, d] of batch) {
        io.emit("presence:update", { userId: uid, ...d });
      }
    }, 200);
  }

  async function reconcilePresence() {
    try {
      const sockets = await io.fetchSockets();
      const counts = new Map<string, number>();
      for (const s of sockets) {
        const uid = s.data.userId as string | undefined;
        if (uid) counts.set(uid, (counts.get(uid) ?? 0) + 1);
      }
      const staleKeys = await redis.keys("user_conn:*");
      const pipeline = redis.pipeline();
      pipeline.del(ONLINE_USERS_KEY);
      for (const key of staleKeys) pipeline.del(key);
      for (const [uid, c] of counts) {
        pipeline.set(userConnKey(uid), c);
        pipeline.sadd(ONLINE_USERS_KEY, uid);
      }
      await pipeline.exec();
    } catch (err) {
      console.error("[presence] reconcile failed", err);
    }
  }

  setInterval(async () => {
    try {
      const won = await redis.set("presence:reconcile:lock", NODE_ID, "PX", 25000, "NX");
      if (won === "OK") await reconcilePresence();
    } catch {}
  }, 30_000).unref();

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

    let cameOnline = false;
    try {
      const count = await redis.incr(userConnKey(userId));
      if (count === 1) {
        await redis.sadd(ONLINE_USERS_KEY, userId);
        cameOnline = true;
      }
    } catch (err) {
      console.error("[presence] incr failed", err);
    }
    if (cameOnline) broadcastPresence(userId, { online: true });
    try {
      socket.emit("presence:list", await redis.smembers(ONLINE_USERS_KEY));
    } catch {}

    socket.on("message:send", async (payload, ack) => {
      try {
        const { conversationId, type = "text", content = "", replyToId, attachments = [], mentionIds = [] } = payload ?? {};
        if (!conversationId) return ack?.({ error: "missing conversationId" });
        if (!VALID_MESSAGE_TYPES.has(type)) return ack?.({ error: "invalid type" });
        if (typeof content !== "string" || content.length > MAX_TEXT_LENGTH) {
          return ack?.({ error: "内容过长" });
        }
        if (MEDIA_MESSAGE_TYPES.has(type) && (!Array.isArray(attachments) || attachments.length === 0)) {
          return ack?.({ error: "missing attachments" });
        }
        if (type === "game") return ack?.({ error: "game messages must be created via /api/games/session" });

        const member = await prisma.conversationMember.findUnique({
          where: { conversationId_userId: { conversationId, userId } },
        });
        if (!member) return ack?.({ error: "not a member" });

        let validMentionIds: string[] = [];
        if (Array.isArray(mentionIds) && mentionIds.length > 0) {
          const members = await prisma.conversationMember.findMany({
            where: { conversationId },
            select: { userId: true },
          });
          const memberIds = new Set(members.map((m) => m.userId));
          validMentionIds = mentionIds.filter((id: unknown) => typeof id === "string" && id !== userId && memberIds.has(id));
        }

        const message = await prisma.message.create({
          data: {
            conversationId,
            senderId: userId,
            type,
            content,
            replyToId: replyToId ?? null,
            mentionIds: validMentionIds,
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
          include: messageInclude,
        });

        await prisma.$transaction([
          prisma.conversation.update({ where: { id: conversationId }, data: { updatedAt: new Date() } }),
          prisma.conversationMember.update({
            where: { conversationId_userId: { conversationId, userId } },
            data: { lastReadAt: new Date() },
          }),
        ]);
        await reopenClosedConversation(conversationId, message.createdAt);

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

    socket.on("message:edit", async (payload, ack) => {
      try {
        const { messageId, content } = payload ?? {};
        if (!messageId || typeof content !== "string") return ack?.({ error: "invalid" });
        const trimmed = content.trim();
        if (!trimmed || trimmed.length > MAX_TEXT_LENGTH) return ack?.({ error: "内容为空或过长" });
        const msg = await prisma.message.findUnique({ where: { id: messageId } });
        if (!msg || msg.senderId !== userId || msg.recalledAt || msg.type !== "text") {
          return ack?.({ error: "invalid" });
        }
        const updated = await prisma.message.update({
          where: { id: messageId },
          data: { content: trimmed, editedAt: new Date() },
        });
        io.to(`conv:${msg.conversationId}`).emit("message:edited", {
          messageId,
          conversationId: msg.conversationId,
          content: updated.content,
          editedAt: updated.editedAt!.toISOString(),
        });
        ack?.({ ok: true });
      } catch {
        ack?.({ error: "edit failed" });
      }
    });

    socket.on("message:react", async (payload, ack) => {
      try {
        const { messageId, emoji } = payload ?? {};
        if (!messageId || typeof emoji !== "string" || !REACTION_EMOJIS.has(emoji)) {
          return ack?.({ error: "invalid" });
        }
        const msg = await prisma.message.findUnique({ where: { id: messageId } });
        if (!msg || msg.recalledAt) return ack?.({ error: "invalid" });
        const member = await prisma.conversationMember.findUnique({
          where: { conversationId_userId: { conversationId: msg.conversationId, userId } },
        });
        if (!member) return ack?.({ error: "not a member" });

        const existing = await prisma.reaction.findUnique({
          where: { messageId_userId: { messageId, userId } },
        });
        if (existing?.emoji === emoji) {
          await prisma.reaction.delete({ where: { id: existing.id } });
        } else if (existing) {
          await prisma.reaction.update({ where: { id: existing.id }, data: { emoji } });
        } else {
          await prisma.reaction.create({ data: { messageId, userId, emoji } });
        }
        const reactions = await prisma.reaction.findMany({
          where: { messageId },
          select: { emoji: true, userId: true },
        });
        io.to(`conv:${msg.conversationId}`).emit("message:reaction", {
          messageId,
          conversationId: msg.conversationId,
          reactions,
        });
        ack?.({ ok: true });
      } catch {
        ack?.({ error: "react failed" });
      }
    });

    socket.on("message:forward", async (payload, ack) => {
      try {
        const { messageIds, targetConversationId } = payload ?? {};
        if (!Array.isArray(messageIds) || messageIds.length === 0 || messageIds.length > 20 || !targetConversationId) {
          return ack?.({ error: "invalid" });
        }
        const targetMember = await prisma.conversationMember.findUnique({
          where: { conversationId_userId: { conversationId: targetConversationId, userId } },
        });
        if (!targetMember) return ack?.({ error: "not a member" });

        const myMemberships = await prisma.conversationMember.findMany({
          where: { userId },
          select: { conversationId: true },
        });
        const myConvIds = new Set(myMemberships.map((m) => m.conversationId));

        const sources = await prisma.message.findMany({
          where: { id: { in: messageIds } },
          include: { attachments: true },
          orderBy: { createdAt: "asc" },
        });
        const forwardable = sources.filter(
          (m) => myConvIds.has(m.conversationId) && !m.recalledAt && m.type !== "system"
        );
        if (forwardable.length === 0) return ack?.({ error: "没有可转发的消息" });

        const created: string[] = [];
        for (const src of forwardable) {
          const message = await prisma.message.create({
            data: {
              conversationId: targetConversationId,
              senderId: userId,
              type: src.type,
              content: src.content,
              ...(src.type === "game" && src.gameId ? { gameId: src.gameId } : {}),
              attachments: {
                create: src.attachments.map((a) => ({
                  fileName: a.fileName,
                  mimeType: a.mimeType,
                  size: a.size,
                  objectKey: a.objectKey,
                  url: a.url,
                  width: a.width,
                  height: a.height,
                  duration: a.duration,
                })),
              },
            },
            include: messageInclude,
          });
          created.push(message.id);
          await prisma.conversation.update({
            where: { id: targetConversationId },
            data: { updatedAt: new Date() },
          });
          await reopenClosedConversation(targetConversationId, message.createdAt);
          io.to(`conv:${targetConversationId}`).emit("message:new", message);
        }
        await prisma.conversationMember.update({
          where: { conversationId_userId: { conversationId: targetConversationId, userId } },
          data: { lastReadAt: new Date() },
        });
        ack?.({ ok: true, count: created.length });
      } catch {
        ack?.({ error: "forward failed" });
      }
    });

    socket.on("message:forward-merged", async (payload, ack) => {
      try {
        const { messageIds, targetConversationId } = payload ?? {};
        if (!Array.isArray(messageIds) || messageIds.length === 0 || messageIds.length > 20 || !targetConversationId) {
          return ack?.({ error: "invalid" });
        }
        const targetMember = await prisma.conversationMember.findUnique({
          where: { conversationId_userId: { conversationId: targetConversationId, userId } },
        });
        if (!targetMember) return ack?.({ error: "not a member" });

        const myMemberships = await prisma.conversationMember.findMany({
          where: { userId },
          select: { conversationId: true },
        });
        const myConvIds = new Set(myMemberships.map((m) => m.conversationId));

        const sources = await prisma.message.findMany({
          where: { id: { in: messageIds } },
          include: { attachments: true, sender: { select: { name: true, avatarUrl: true } } },
          orderBy: { createdAt: "asc" },
        });
        const forwardable = sources.filter(
          (m) => myConvIds.has(m.conversationId) && !m.recalledAt && m.type !== "system"
        );
        if (forwardable.length === 0) return ack?.({ error: "没有可转发的消息" });

        const sourceConvId = forwardable[0].conversationId;
        const sourceConv = await prisma.conversation.findUnique({
          where: { id: sourceConvId },
          include: { members: { include: { user: { select: { name: true } } } } },
        });

        let title = "聊天记录";
        if (sourceConv) {
          if (sourceConv.type === "group") {
            title = `${sourceConv.name ?? "群聊"}的聊天记录`;
          } else {
            const names = sourceConv.members.map((m) => m.user.name);
            title = names.length === 2 ? `${names[0]}和${names[1]}的聊天记录` : "聊天记录";
          }
        }

        const mergedMessages = forwardable.map((m) => {
          const asText = m.type === "merged" || m.type === "game";
          return {
            senderName: m.sender.name,
            senderAvatarUrl: m.sender.avatarUrl,
            type: asText ? "text" : m.type,
            content: m.type === "merged" ? "[聊天记录]" : m.type === "game" ? gameCardLabel(m.content) : m.content,
            createdAt: m.createdAt.toISOString(),
            attachments: asText ? [] : m.attachments.map((a) => ({
              fileName: a.fileName,
              mimeType: a.mimeType,
              size: a.size,
              objectKey: a.objectKey,
              url: a.url,
              width: a.width,
              height: a.height,
              duration: a.duration,
            })),
          };
        });

        const message = await prisma.message.create({
          data: {
            conversationId: targetConversationId,
            senderId: userId,
            type: "merged",
            content: JSON.stringify({ title, messages: mergedMessages }),
          },
          include: messageInclude,
        });

        await prisma.conversation.update({
          where: { id: targetConversationId },
          data: { updatedAt: new Date() },
        });
        await reopenClosedConversation(targetConversationId, message.createdAt);
        await prisma.conversationMember.update({
          where: { conversationId_userId: { conversationId: targetConversationId, userId } },
          data: { lastReadAt: new Date() },
        });
        io.to(`conv:${targetConversationId}`).emit("message:new", message);
        ack?.({ ok: true, count: 1 });
      } catch {
        ack?.({ error: "forward failed" });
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

    socket.on("friend:request", async (payload, ack) => {
      try {
        const { toUserId } = payload ?? {};
        if (!toUserId || toUserId === userId) return ack?.({ error: "invalid target" });
        const target = await prisma.user.findUnique({
          where: { id: toUserId },
          select: { id: true, name: true, avatarUrl: true },
        });
        if (!target) return ack?.({ error: "用户不存在" });

        const pairKey = [userId, toUserId].sort().join(":");
        const existing = await prisma.friendship.findUnique({ where: { pairKey } });

        if (existing?.status === "accepted") return ack?.({ error: "已经是好友了" });

        if (existing?.status === "pending" && existing.requesterId === userId) {
          return ack?.({ error: "请求已发送，等待对方处理" });
        }

        if (existing?.status === "pending" && existing.addresseeId === userId) {
          const updated = await prisma.friendship.update({
            where: { id: existing.id },
            data: { status: "accepted", respondedAt: new Date() },
          });
          const me = await prisma.user.findUnique({
            where: { id: userId },
            select: { id: true, name: true, avatarUrl: true },
          });
          io.to(`user:${toUserId}`).emit("friend:accepted", { user: me });
          io.to(`user:${userId}`).emit("friend:accepted", { user: target });
          return ack?.({ autoAccepted: true, friendshipId: updated.id });
        }

        const request = await prisma.friendship.create({
          data: { requesterId: userId, addresseeId: toUserId, pairKey },
          include: { requester: { select: { id: true, name: true, avatarUrl: true } } },
        });
        io.to(`user:${toUserId}`).emit("friend:request:new", {
          id: request.id,
          user: request.requester,
          createdAt: request.createdAt.toISOString(),
        });
        ack?.({ request: { id: request.id } });
      } catch {
        ack?.({ error: "request failed" });
      }
    });

    socket.on("friend:respond", async (payload, ack) => {
      try {
        const { requestId, action } = payload ?? {};
        if (!requestId || (action !== "accept" && action !== "decline")) return ack?.({ error: "invalid" });
        const request = await prisma.friendship.findUnique({ where: { id: requestId } });
        if (!request || request.status !== "pending" || request.addresseeId !== userId) {
          return ack?.({ error: "请求不存在或已处理" });
        }

        if (action === "accept") {
          await prisma.friendship.update({
            where: { id: request.id },
            data: { status: "accepted", respondedAt: new Date() },
          });
          const me = await prisma.user.findUnique({
            where: { id: userId },
            select: { id: true, name: true, avatarUrl: true },
          });
          const requester = await prisma.user.findUnique({
            where: { id: request.requesterId },
            select: { id: true, name: true, avatarUrl: true },
          });
          io.to(`user:${request.requesterId}`).emit("friend:accepted", { user: me });
          io.to(`user:${userId}`).emit("friend:accepted", { user: requester });
        } else {
          await prisma.friendship.delete({ where: { id: request.id } });
          io.to(`user:${request.requesterId}`).emit("friend:declined", { userId });
        }
        ack?.({ ok: true });
      } catch {
        ack?.({ error: "respond failed" });
      }
    });

    socket.on("friend:remove", async (payload, ack) => {
      try {
        const { userId: friendId } = payload ?? {};
        if (!friendId) return ack?.({ error: "invalid" });
        const pairKey = [userId, friendId].sort().join(":");
        const existing = await prisma.friendship.findUnique({ where: { pairKey } });
        if (!existing || existing.status !== "accepted") return ack?.({ error: "不是好友" });
        await prisma.friendship.delete({ where: { id: existing.id } });
        io.to(`user:${friendId}`).emit("friend:removed", { userId });
        ack?.({ ok: true });
      } catch {
        ack?.({ error: "remove failed" });
      }
    });

    async function emitSystemMessage(conversationId: string, content: string) {
      const message = await prisma.message.create({
        data: { conversationId, senderId: userId, type: "system", content },
        include: messageInclude,
      });
      await prisma.conversation.update({ where: { id: conversationId }, data: { updatedAt: new Date() } });
      await reopenClosedConversation(conversationId, message.createdAt);
      io.to(`conv:${conversationId}`).emit("message:new", message);
    }

    function joinConvRoom(targetUserId: string, conversationId: string) {
      io.in(`user:${targetUserId}`).socketsJoin(`conv:${conversationId}`);
    }

    function leaveConvRoom(targetUserId: string, conversationId: string) {
      io.in(`user:${targetUserId}`).socketsLeave(`conv:${conversationId}`);
    }

    async function reopenClosedConversation(conversationId: string, messageCreatedAt: Date) {
      const closedMembers = await prisma.conversationMember.findMany({
        where: { conversationId, closedAt: { lte: messageCreatedAt } },
        select: { userId: true, foldedAt: true, pinnedAt: true },
      });
      if (closedMembers.length === 0) return;
      await prisma.conversationMember.updateMany({
        where: { conversationId, closedAt: { lte: messageCreatedAt } },
        data: { closedAt: null },
      });
      for (const member of closedMembers) {
        io.to(`user:${member.userId}`).emit("conv:state", {
          conversationId,
          closedAt: null,
          foldedAt: member.foldedAt,
          pinnedAt: member.pinnedAt,
        });
      }
    }

    socket.on("group:invite", async (payload, ack) => {
      try {
        const { conversationId, inviteeId } = payload ?? {};
        if (!conversationId || !inviteeId) return ack?.({ error: "invalid" });

        const conv = await prisma.conversation.findUnique({
          where: { id: conversationId },
          include: { members: true },
        });
        if (!conv || conv.type !== "group") return ack?.({ error: "群聊不存在" });
        const meMember = conv.members.find((m) => m.userId === userId);
        if (!meMember) return ack?.({ error: "not a member" });
        if (conv.members.some((m) => m.userId === inviteeId)) return ack?.({ error: "对方已在群里" });

        const invitee = await prisma.user.findUnique({
          where: { id: inviteeId },
          select: { id: true, name: true, avatarUrl: true },
        });
        if (!invitee) return ack?.({ error: "用户不存在" });

        const pairKey = [userId, inviteeId].sort().join(":");
        const friendship = await prisma.friendship.findUnique({ where: { pairKey } });
        if (!friendship || friendship.status !== "accepted") return ack?.({ error: "只能邀请好友入群" });

        const me = await prisma.user.findUnique({
          where: { id: userId },
          select: { id: true, name: true, avatarUrl: true },
        });

        if (meMember.role === "owner") {
          await prisma.conversationMember.create({ data: { conversationId, userId: inviteeId } });
          joinConvRoom(inviteeId, conversationId);
          await emitSystemMessage(conversationId, `${me!.name} 邀请 ${invitee.name} 加入了群聊`);
          io.to(`conv:${conversationId}`).emit("conv:updated", { conversationId });
          io.to(`user:${inviteeId}`).emit("conv:added", { conversationId });
          return ack?.({ added: true });
        }

        const existing = await prisma.groupInvite.findUnique({
          where: { conversationId_inviteeId: { conversationId, inviteeId } },
        });
        if (existing) return ack?.({ error: "已有人邀请过对方，等待群主处理" });

        const invite = await prisma.groupInvite.create({
          data: { conversationId, inviterId: userId, inviteeId },
        });
        const owner = conv.members.find((m) => m.role === "owner");
        if (owner) {
          io.to(`user:${owner.userId}`).emit("group:invite:new", {
            id: invite.id,
            conversationId,
            groupName: conv.name,
            inviter: me,
            invitee,
            createdAt: invite.createdAt.toISOString(),
          });
        }
        ack?.({ pending: true });
      } catch {
        ack?.({ error: "invite failed" });
      }
    });

    socket.on("group:invite:respond", async (payload, ack) => {
      try {
        const { inviteId, action } = payload ?? {};
        if (!inviteId || (action !== "approve" && action !== "decline")) return ack?.({ error: "invalid" });

        const invite = await prisma.groupInvite.findUnique({
          where: { id: inviteId },
          include: {
            inviter: { select: { id: true, name: true, avatarUrl: true } },
            invitee: { select: { id: true, name: true, avatarUrl: true } },
          },
        });
        if (!invite) return ack?.({ error: "邀请不存在或已处理" });

        const ownerMember = await prisma.conversationMember.findUnique({
          where: { conversationId_userId: { conversationId: invite.conversationId, userId } },
        });
        if (!ownerMember || ownerMember.role !== "owner") return ack?.({ error: "只有群主能处理邀请" });

        await prisma.groupInvite.delete({ where: { id: invite.id } });

        if (action === "approve") {
          const already = await prisma.conversationMember.findUnique({
            where: { conversationId_userId: { conversationId: invite.conversationId, userId: invite.inviteeId } },
          });
          if (!already) {
            await prisma.conversationMember.create({
              data: { conversationId: invite.conversationId, userId: invite.inviteeId },
            });
            joinConvRoom(invite.inviteeId, invite.conversationId);
            await emitSystemMessage(invite.conversationId, `${invite.inviter.name} 邀请 ${invite.invitee.name} 加入了群聊`);
            io.to(`conv:${invite.conversationId}`).emit("conv:updated", { conversationId: invite.conversationId });
            io.to(`user:${invite.inviteeId}`).emit("conv:added", { conversationId: invite.conversationId });
          }
        }
        io.to(`user:${invite.inviterId}`).emit("group:invite:resolved", {
          conversationId: invite.conversationId,
          inviteeId: invite.inviteeId,
          action,
        });
        ack?.({ ok: true });
      } catch {
        ack?.({ error: "respond failed" });
      }
    });

    socket.on("group:member:remove", async (payload, ack) => {
      try {
        const { conversationId, userId: targetId } = payload ?? {};
        if (!conversationId || !targetId || targetId === userId) return ack?.({ error: "invalid" });

        const [meMember, targetMember] = await Promise.all([
          prisma.conversationMember.findUnique({ where: { conversationId_userId: { conversationId, userId } } }),
          prisma.conversationMember.findUnique({ where: { conversationId_userId: { conversationId, userId: targetId } } }),
        ]);
        if (!meMember || meMember.role !== "owner") return ack?.({ error: "只有群主能移出成员" });
        if (!targetMember) return ack?.({ error: "对方不在群里" });

        await prisma.conversationMember.delete({ where: { id: targetMember.id } });
        leaveConvRoom(targetId, conversationId);

        const [me, target] = await Promise.all([
          prisma.user.findUnique({ where: { id: userId }, select: { name: true } }),
          prisma.user.findUnique({ where: { id: targetId }, select: { name: true } }),
        ]);
        await emitSystemMessage(conversationId, `${me!.name} 将 ${target!.name} 移出了群聊`);
        io.to(`conv:${conversationId}`).emit("conv:updated", { conversationId });
        io.to(`user:${targetId}`).emit("conv:removed", { conversationId });
        ack?.({ ok: true });
      } catch {
        ack?.({ error: "remove failed" });
      }
    });

    socket.on("group:leave", async (payload, ack) => {
      try {
        const { conversationId } = payload ?? {};
        if (!conversationId) return ack?.({ error: "invalid" });

        const conv = await prisma.conversation.findUnique({
          where: { id: conversationId },
          include: { members: { orderBy: { joinedAt: "asc" } } },
        });
        const meMember = conv?.members.find((m) => m.userId === userId);
        if (!conv || conv.type !== "group" || !meMember) return ack?.({ error: "invalid" });

        const me = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
        const others = conv.members.filter((m) => m.userId !== userId);

        if (meMember.role === "owner" && others.length === 0) {
          await prisma.conversation.delete({ where: { id: conversationId } });
          leaveConvRoom(userId, conversationId);
          io.to(`user:${userId}`).emit("conv:removed", { conversationId });
          return ack?.({ ok: true, dissolved: true });
        }

        await prisma.conversationMember.delete({ where: { id: meMember.id } });
        leaveConvRoom(userId, conversationId);

        let content = `${me!.name} 退出了群聊`;
        if (meMember.role === "owner") {
          const newOwner = others[0];
          await prisma.conversationMember.update({ where: { id: newOwner.id }, data: { role: "owner" } });
          const newOwnerUser = await prisma.user.findUnique({ where: { id: newOwner.userId }, select: { name: true } });
          content = `${me!.name} 退出了群聊，群主已转让给 ${newOwnerUser!.name}`;
        }
        await emitSystemMessage(conversationId, content);
        io.to(`conv:${conversationId}`).emit("conv:updated", { conversationId });
        io.to(`user:${userId}`).emit("conv:removed", { conversationId });
        ack?.({ ok: true });
      } catch {
        ack?.({ error: "leave failed" });
      }
    });

    socket.on("group:update", async (payload, ack) => {
      try {
        const { conversationId, name, announcement, avatarUrl } = payload ?? {};
        if (!conversationId) return ack?.({ error: "invalid" });

        const meMember = await prisma.conversationMember.findUnique({
          where: { conversationId_userId: { conversationId, userId } },
        });
        if (!meMember || meMember.role !== "owner") return ack?.({ error: "只有群主能修改群信息" });

        const data: { name?: string; announcement?: string; avatarUrl?: string } = {};
        if (typeof name === "string") {
          const trimmed = name.trim();
          if (!trimmed || trimmed.length > 50) return ack?.({ error: "群名需为 1-50 字" });
          data.name = trimmed;
        }
        if (typeof announcement === "string") {
          if (announcement.length > 500) return ack?.({ error: "公告最多 500 字" });
          data.announcement = announcement;
        }
        if (typeof avatarUrl === "string") data.avatarUrl = avatarUrl;
        if (Object.keys(data).length === 0) return ack?.({ error: "nothing to update" });

        const updated = await prisma.conversation.update({ where: { id: conversationId }, data });
        if (data.announcement !== undefined) {
          await emitSystemMessage(conversationId, data.announcement ? "群主更新了群公告" : "群主清空了群公告");
        }
        io.to(`conv:${conversationId}`).emit("conv:updated", {
          conversationId,
          name: updated.name,
          avatarUrl: updated.avatarUrl,
          announcement: updated.announcement,
        });
        ack?.({ ok: true });
      } catch {
        ack?.({ error: "update failed" });
      }
    });

    socket.on("group:dissolve", async (payload, ack) => {
      try {
        const { conversationId } = payload ?? {};
        if (!conversationId) return ack?.({ error: "invalid" });

        const conv = await prisma.conversation.findUnique({
          where: { id: conversationId },
          include: { members: true },
        });
        const meMember = conv?.members.find((m) => m.userId === userId);
        if (!conv || conv.type !== "group" || !meMember || meMember.role !== "owner") {
          return ack?.({ error: "只有群主能解散群聊" });
        }

        await prisma.conversation.delete({ where: { id: conversationId } });
        for (const m of conv.members) {
          leaveConvRoom(m.userId, conversationId);
          io.to(`user:${m.userId}`).emit("conv:removed", { conversationId });
        }
        ack?.({ ok: true });
      } catch {
        ack?.({ error: "dissolve failed" });
      }
    });

    socket.on("conv:join", async (payload) => {
      const { conversationId } = payload ?? {};
      if (!conversationId) return;
      const member = await prisma.conversationMember.findUnique({
        where: { conversationId_userId: { conversationId, userId } },
      });
      if (member) socket.join(`conv:${conversationId}`);
    });

    socket.on("disconnect", async () => {
      let wentOffline = false;
      try {
        const remaining = await redis.decr(userConnKey(userId));
        if (remaining <= 0) {
          await redis.del(userConnKey(userId));
          await redis.srem(ONLINE_USERS_KEY, userId);
          wentOffline = true;
        }
      } catch (err) {
        console.error("[presence] decr failed", err);
      }
      if (wentOffline) {
        const lastSeenAt = new Date();
        await prisma.user.update({ where: { id: userId }, data: { lastSeenAt } }).catch(() => {});
        broadcastPresence(userId, { online: false, lastSeenAt: lastSeenAt.toISOString() });
      }
    });
  });

  httpServer.listen(port, () => {
    console.log(`> Ready on http://localhost:${port}`);
  });
});
