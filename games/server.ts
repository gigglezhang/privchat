import { createServer } from "node:http";
import { parse } from "node:url";
import next from "next";
import { Server } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import { createRedisConnection } from "./src/lib/redis";
import { verifyGameToken, type GameTicketPayload } from "./src/lib/ticket";
import {
  gameRoom,
  userRoom,
  handleJoin,
  handleStart,
  handlePickWord,
  handleGuess,
  handleDisconnect,
  handlePing,
  HandlerError,
} from "./src/lib/engine";
import { loadState, loadStrokes, appendStroke, isValidStroke } from "./src/lib/store";
import { sanitize } from "./src/lib/protocol";

const dev = process.env.NODE_ENV !== "production";
const port = parseInt(process.env.PORT ?? "3100", 10);

const app = next({ dev });
const handle = app.getRequestHandler();

function parseCookies(header?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx > -1) out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

app.prepare().then(() => {
  const httpServer = createServer((req, res) => {
    handle(req, res, parse(req.url ?? "/", true));
  });

  const io = new Server(httpServer, { path: "/games/socket.io" });
  io.adapter(createAdapter(createRedisConnection(), createRedisConnection()));

  io.use((socket, next) => {
    const cookies = parseCookies(socket.handshake.headers.cookie);
    const raw = cookies["game_session"];
    const player = raw ? verifyGameToken(raw) : null;
    if (!player) return next(new Error("unauthorized"));
    socket.data.player = player;
    next();
  });

  io.on("connection", (socket) => {
    const player = socket.data.player as GameTicketPayload;
    const gameId = player.gameId;
    socket.join(userRoom(player.uid));

    socket.on("game:join", async (_payload, ack) => {
      try {
        const result = await handleJoin(io, gameId, {
          uid: player.uid,
          name: player.name,
          avatarUrl: player.avatarUrl,
        });
        if (!result.ok) return ack?.({ error: result.error });
        socket.join(gameRoom(gameId));
        const state = await loadState(gameId);
        if (!state) return ack?.({ error: "游戏不存在或已结束" });
        const strokes = state.round?.phase === "drawing" ? await loadStrokes(gameId) : [];
        ack?.({ state: sanitize(state), strokes, me: { userId: player.uid, name: player.name } });
      } catch (err) {
        ack?.({ error: err instanceof HandlerError ? err.message : "加入失败" });
      }
    });

    socket.on("game:start", async (_payload, ack) => {
      try {
        const result = await handleStart(io, gameId, player.uid);
        if (!result.ok) return ack?.({ error: result.error });
        ack?.({ ok: true });
      } catch (err) {
        ack?.({ error: err instanceof HandlerError ? err.message : "开始失败" });
      }
    });

    socket.on("game:pick-word", async (payload, ack) => {
      try {
        const result = await handlePickWord(io, gameId, player.uid, payload?.word);
        if (!result.ok) return ack?.({ error: result.error });
        ack?.({ ok: true });
      } catch (err) {
        ack?.({ error: err instanceof HandlerError ? err.message : "选词失败" });
      }
    });

    socket.on("game:stroke", async (payload) => {
      try {
        const stroke = payload?.stroke;
        if (!isValidStroke(stroke)) return;
        const state = await loadState(gameId);
        if (!state || state.status !== "playing") return;
        const r = state.round;
        if (!r || r.phase !== "drawing" || r.drawerId !== player.uid) return;
        await appendStroke(gameId, stroke);
        socket.to(gameRoom(gameId)).emit("game:stroke", { stroke });
      } catch {}
    });

    socket.on("game:guess", async (payload, ack) => {
      try {
        const result = await handleGuess(io, gameId, { uid: player.uid, name: player.name }, payload?.text);
        if (!result.ok) return ack?.({ error: result.error });
        ack?.({ ok: true });
      } catch (err) {
        ack?.({ error: err instanceof HandlerError ? err.message : "猜测失败" });
      }
    });

    let lastReactAt = 0;
    socket.on("game:react", (payload) => {
      try {
        const emoji = payload?.emoji;
        if (typeof emoji !== "string") return;
        const codepoints = [...emoji];
        if (codepoints.length < 1 || codepoints.length > 8) return;
        if (/[\u0000-\u001f\s]/.test(emoji)) return;
        const now = Date.now();
        if (now - lastReactAt < 800) return;
        lastReactAt = now;
        io.to(gameRoom(gameId)).emit("game:react", { uid: player.uid, name: player.name, emoji });
      } catch {}
    });

    socket.on("game:ping", async () => {
      try {
        await handlePing(io, gameId);
      } catch {}
    });

    socket.on("disconnect", () => {
      void handleDisconnect(io, gameId, player.uid).catch(() => {});
    });
  });

  httpServer.listen(port, () => {
    console.log(`[games] ready on :${port}`);
  });
});
