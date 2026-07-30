import { createServer } from "node:http";
import { parse } from "node:url";
import next from "next";
import { Server } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import { createRedisConnection } from "./src/lib/redis";
import { verifyGameToken, type GameTicketPayload } from "./src/lib/ticket";
import { userRoom } from "./src/lib/rooms";
import {
  gameRoom,
  handleJoin,
  handleStart,
  handlePickWord,
  handleGuess,
  handleDisconnect,
  handlePing,
  HandlerError,
} from "./src/games/draw-guess/engine";
import { loadState, loadStrokes, appendStroke, isValidStroke } from "./src/games/draw-guess/store";
import { sanitize } from "./src/games/draw-guess/protocol";
import {
  ddzRoom,
  handleJoin as ddzJoin,
  handleTakeSeat as ddzTakeSeat,
  handleLeaveSeat as ddzLeaveSeat,
  handleAddBot as ddzAddBot,
  handleRemoveBot as ddzRemoveBot,
  handleStart as ddzStart,
  handleBid as ddzBid,
  handlePlay as ddzPlay,
  handlePass as ddzPass,
  handleHint as ddzHint,
  handleTrustee as ddzTrustee,
  handleRelief as ddzRelief,
  handleDisconnect as ddzDisconnect,
  handlePing as ddzPing,
  HandlerError as DdzHandlerError,
} from "./src/games/doudizhu/engine";
import { loadDdzState } from "./src/games/doudizhu/store";
import { sanitize as ddzSanitize } from "./src/games/doudizhu/protocol";
import {
  spyRoom,
  handleJoin as spyJoin,
  handleTakeSeat as spyTakeSeat,
  handleLeaveSeat as spyLeaveSeat,
  handleAddBot as spyAddBot,
  handleRemoveBot as spyRemoveBot,
  handleStart as spyStart,
  handleConfig as spyConfig,
  handleDescribe as spyDescribe,
  handleVote as spyVote,
  handleGuess as spyGuess,
  handleTrustee as spyTrustee,
  handleDisconnect as spyDisconnect,
  handlePing as spyPing,
  HandlerError as SpyHandlerError,
} from "./src/games/spy/engine";
import { loadSpyState } from "./src/games/spy/store";
import { sanitize as spySanitize } from "./src/games/spy/protocol";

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

    const isDdz = () => player.gameType === "doudizhu";
    const ddzErr = (err: unknown, fallback: string) => (err instanceof DdzHandlerError ? err.message : fallback);

    socket.on("ddz:join", async (_payload, ack) => {
      try {
        if (!isDdz()) return ack?.({ error: "游戏类型不匹配" });
        const result = await ddzJoin(io, gameId, { uid: player.uid, name: player.name, avatarUrl: player.avatarUrl });
        if (!result.ok) return ack?.({ error: result.error });
        socket.join(ddzRoom(gameId));
        const state = await loadDdzState(gameId);
        if (!state) return ack?.({ error: "游戏不存在或已结束" });
        ack?.({
          state: ddzSanitize(state),
          hand: state.hands[player.uid] ?? null,
          me: { userId: player.uid, name: player.name },
        });
      } catch (err) {
        ack?.({ error: ddzErr(err, "加入失败") });
      }
    });

    socket.on("ddz:take-seat", async (payload, ack) => {
      try {
        const result = await ddzTakeSeat(io, gameId, player.uid, payload?.seat);
        if (!result.ok) return ack?.({ error: result.error });
        ack?.({ ok: true });
      } catch (err) {
        ack?.({ error: ddzErr(err, "入座失败") });
      }
    });

    socket.on("ddz:leave-seat", async (_payload, ack) => {
      try {
        const result = await ddzLeaveSeat(io, gameId, player.uid);
        if (!result.ok) return ack?.({ error: result.error });
        ack?.({ ok: true });
      } catch (err) {
        ack?.({ error: ddzErr(err, "操作失败") });
      }
    });

    socket.on("ddz:add-bot", async (payload, ack) => {
      try {
        const result = await ddzAddBot(io, gameId, player.uid, payload?.seat, payload?.level);
        if (!result.ok) return ack?.({ error: result.error });
        ack?.({ ok: true });
      } catch (err) {
        ack?.({ error: ddzErr(err, "添加人机失败") });
      }
    });

    socket.on("ddz:remove-bot", async (payload, ack) => {
      try {
        const result = await ddzRemoveBot(io, gameId, player.uid, payload?.seat);
        if (!result.ok) return ack?.({ error: result.error });
        ack?.({ ok: true });
      } catch (err) {
        ack?.({ error: ddzErr(err, "移除人机失败") });
      }
    });

    socket.on("ddz:start", async (_payload, ack) => {
      try {
        const result = await ddzStart(io, gameId, player.uid);
        if (!result.ok) return ack?.({ error: result.error });
        ack?.({ ok: true });
      } catch (err) {
        ack?.({ error: ddzErr(err, "开始失败") });
      }
    });

    socket.on("ddz:bid", async (payload, ack) => {
      try {
        const result = await ddzBid(io, gameId, player.uid, payload?.action);
        if (!result.ok) return ack?.({ error: result.error });
        ack?.({ ok: true });
      } catch (err) {
        ack?.({ error: ddzErr(err, "操作失败") });
      }
    });

    socket.on("ddz:play", async (payload, ack) => {
      try {
        const result = await ddzPlay(io, gameId, player.uid, payload?.cards);
        if (!result.ok) return ack?.({ error: result.error });
        ack?.({ ok: true });
      } catch (err) {
        ack?.({ error: ddzErr(err, "出牌失败") });
      }
    });

    socket.on("ddz:pass", async (_payload, ack) => {
      try {
        const result = await ddzPass(io, gameId, player.uid);
        if (!result.ok) return ack?.({ error: result.error });
        ack?.({ ok: true });
      } catch (err) {
        ack?.({ error: ddzErr(err, "操作失败") });
      }
    });

    socket.on("ddz:hint", async (_payload, ack) => {
      try {
        const result = await ddzHint(io, gameId, player.uid);
        if (!result.ok) return ack?.({ error: result.error });
        ack?.({ ok: true, cards: result.value?.cards ?? null });
      } catch (err) {
        ack?.({ error: ddzErr(err, "提示失败") });
      }
    });

    socket.on("ddz:trustee", async (payload, ack) => {
      try {
        const result = await ddzTrustee(io, gameId, player.uid, payload?.on);
        if (!result.ok) return ack?.({ error: result.error });
        ack?.({ ok: true });
      } catch (err) {
        ack?.({ error: ddzErr(err, "操作失败") });
      }
    });

    socket.on("ddz:relief", async (_payload, ack) => {
      try {
        const result = await ddzRelief(io, gameId, player.uid);
        if (!result.ok) return ack?.({ error: result.error });
        ack?.({ ok: true, balance: result.value?.balance, reliefRemaining: result.value?.reliefRemaining });
      } catch (err) {
        ack?.({ error: ddzErr(err, "领取失败") });
      }
    });

    socket.on("ddz:react", (payload) => {
      try {
        const emoji = payload?.emoji;
        if (typeof emoji !== "string") return;
        const codepoints = [...emoji];
        if (codepoints.length < 1 || codepoints.length > 8) return;
        if (/[\x00-\x1f\s]/.test(emoji)) return;
        const now = Date.now();
        if (now - lastReactAt < 800) return;
        lastReactAt = now;
        io.to(ddzRoom(gameId)).emit("ddz:react", { uid: player.uid, name: player.name, emoji });
      } catch {}
    });

    socket.on("ddz:ping", async () => {
      try {
        if (isDdz()) await ddzPing(io, gameId);
      } catch {}
    });

    const isSpy = () => player.gameType === "spy";
    const spyErr = (err: unknown, fallback: string) => (err instanceof SpyHandlerError ? err.message : fallback);

    socket.on("spy:join", async (_payload, ack) => {
      try {
        if (!isSpy()) return ack?.({ error: "游戏类型不匹配" });
        const result = await spyJoin(io, gameId, { uid: player.uid, name: player.name, avatarUrl: player.avatarUrl });
        if (!result.ok) return ack?.({ error: result.error });
        socket.join(spyRoom(gameId));
        const state = await loadSpyState(gameId);
        if (!state) return ack?.({ error: "游戏不存在或已结束" });
        ack?.({
          state: spySanitize(state),
          word: result.value?.word ?? null,
          me: { userId: player.uid, name: player.name },
        });
      } catch (err) {
        ack?.({ error: spyErr(err, "加入失败") });
      }
    });

    socket.on("spy:take-seat", async (payload, ack) => {
      try {
        const result = await spyTakeSeat(io, gameId, player.uid, payload?.seat);
        if (!result.ok) return ack?.({ error: result.error });
        ack?.({ ok: true });
      } catch (err) {
        ack?.({ error: spyErr(err, "入座失败") });
      }
    });

    socket.on("spy:leave-seat", async (_payload, ack) => {
      try {
        const result = await spyLeaveSeat(io, gameId, player.uid);
        if (!result.ok) return ack?.({ error: result.error });
        ack?.({ ok: true });
      } catch (err) {
        ack?.({ error: spyErr(err, "操作失败") });
      }
    });

    socket.on("spy:add-bot", async (payload, ack) => {
      try {
        const result = await spyAddBot(io, gameId, player.uid, payload?.seat, payload?.level);
        if (!result.ok) return ack?.({ error: result.error });
        ack?.({ ok: true });
      } catch (err) {
        ack?.({ error: spyErr(err, "添加人机失败") });
      }
    });

    socket.on("spy:remove-bot", async (payload, ack) => {
      try {
        const result = await spyRemoveBot(io, gameId, player.uid, payload?.seat);
        if (!result.ok) return ack?.({ error: result.error });
        ack?.({ ok: true });
      } catch (err) {
        ack?.({ error: spyErr(err, "移除人机失败") });
      }
    });

    socket.on("spy:start", async (_payload, ack) => {
      try {
        const result = await spyStart(io, gameId, player.uid);
        if (!result.ok) return ack?.({ error: result.error });
        ack?.({ ok: true });
      } catch (err) {
        ack?.({ error: spyErr(err, "开始失败") });
      }
    });

    socket.on("spy:config", async (payload, ack) => {
      try {
        const result = await spyConfig(io, gameId, player.uid, payload?.config);
        if (!result.ok) return ack?.({ error: result.error });
        ack?.({ ok: true });
      } catch (err) {
        ack?.({ error: spyErr(err, "配置失败") });
      }
    });

    socket.on("spy:describe", async (payload, ack) => {
      try {
        const result = await spyDescribe(io, gameId, player.uid, payload?.text);
        if (!result.ok) return ack?.({ error: result.error });
        ack?.({ ok: true });
      } catch (err) {
        ack?.({ error: spyErr(err, "发言失败") });
      }
    });

    socket.on("spy:vote", async (payload, ack) => {
      try {
        const result = await spyVote(io, gameId, player.uid, payload?.target);
        if (!result.ok) return ack?.({ error: result.error });
        ack?.({ ok: true });
      } catch (err) {
        ack?.({ error: spyErr(err, "投票失败") });
      }
    });

    socket.on("spy:guess", async (payload, ack) => {
      try {
        const result = await spyGuess(io, gameId, player.uid, payload?.word);
        if (!result.ok) return ack?.({ error: result.error });
        ack?.({ ok: true });
      } catch (err) {
        ack?.({ error: spyErr(err, "猜词失败") });
      }
    });

    socket.on("spy:trustee", async (payload, ack) => {
      try {
        const result = await spyTrustee(io, gameId, player.uid, payload?.on);
        if (!result.ok) return ack?.({ error: result.error });
        ack?.({ ok: true });
      } catch (err) {
        ack?.({ error: spyErr(err, "操作失败") });
      }
    });

    socket.on("spy:react", (payload) => {
      try {
        const emoji = payload?.emoji;
        if (typeof emoji !== "string") return;
        const codepoints = [...emoji];
        if (codepoints.length < 1 || codepoints.length > 8) return;
        if (/[\x00-\x1f\s]/.test(emoji)) return;
        const now = Date.now();
        if (now - lastReactAt < 800) return;
        lastReactAt = now;
        io.to(spyRoom(gameId)).emit("spy:react", { uid: player.uid, name: player.name, emoji });
      } catch {}
    });

    socket.on("spy:ping", async () => {
      try {
        if (isSpy()) await spyPing(io, gameId);
      } catch {}
    });

    socket.on("disconnect", () => {
      void handleDisconnect(io, gameId, player.uid).catch(() => {});
      if (isDdz()) void ddzDisconnect(io, gameId, player.uid).catch(() => {});
      if (isSpy()) void spyDisconnect(io, gameId, player.uid).catch(() => {});
    });
  });

  httpServer.listen(port, () => {
    console.log(`[games] ready on :${port}`);
  });
});
