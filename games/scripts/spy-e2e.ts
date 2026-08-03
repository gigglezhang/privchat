import { io, type Socket } from "socket.io-client";
import { issueGameSession } from "../src/lib/ticket";
import { createSpyState } from "../src/games/spy/store";
import type { ClientState } from "../src/games/spy/protocol";

const SERVER = process.env.GAMES_URL ?? "http://localhost:3100";
const TIMEOUT_MS = 60_000;

console.log("SPY E2E: 需先启动 redis 与 games server（pnpm dev），本脚本直连 http://localhost:3100。");
console.log("SPY E2E: 使用 4 个真人随机发言/投票，不依赖 LLM。");

const gameId = `e2e-spy-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const cid = `cid-${gameId}`;
const uids = ["u1", "u2", "u3", "u4"];
const starter = uids[0];

const DESCRIBES = ["它是一种常见的东西", "我平时经常接触到", "大家都应该见过", "这个东西很有意思", "生活中离不开它"];
const GUESSES = ["苹果", "地铁", "微信", "咖啡", "猫"];

function rand<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

type Ack = { ok?: boolean; error?: string; state?: ClientState };

function makeToken(uid: string): string {
  return issueGameSession(
    { uid, cid, gameId, sid: starter, gameType: "spy", name: `玩家${uid}`, avatarUrl: null },
    3600 * 1000
  );
}

function waitConnect(socket: Socket): Promise<void> {
  return new Promise((resolve, reject) => {
    socket.on("connect", () => resolve());
    socket.on("connect_error", (e) => reject(e));
  });
}

function emitAck(socket: Socket, event: string, payload: unknown): Promise<Ack> {
  return new Promise((resolve) => socket.emit(event, payload, (ack: Ack) => resolve(ack ?? {})));
}

async function main() {
  await createSpyState({
    gameId,
    conversationId: cid,
    starterId: starter,
    status: "lobby",
    config: { undercoverCount: 1, hasBlank: false },
    players: [],
    words: null,
    round: 0,
    phase: null,
    turnSeat: 0,
    describes: {},
    votes: {},
    phaseEndsAt: 0,
    eliminatedSeat: null,
    pendingGuessSeat: null,
    tieStreak: 0,
    trustee: {},
    history: [],
    winner: null,
    settle: null,
    reportedPlaying: false,
  });
  console.log("created spy state:", gameId);

  let resolveFinish!: (s: ClientState) => void;
  let rejectFinish!: (e: Error) => void;
  const finished = new Promise<ClientState>((res, rej) => {
    resolveFinish = res;
    rejectFinish = rej;
  });
  const timer = setTimeout(() => rejectFinish(new Error(`E2E 超时（${TIMEOUT_MS}ms）`)), TIMEOUT_MS);

  const acted = new Set<string>();
  const players = uids.map((uid, seat) => ({ uid, seat, socket: null as unknown as Socket }));

  function onState(s: ClientState, uid: string, seat: number, socket: Socket) {
    if (s.status === "finished") {
      resolveFinish(s);
      return;
    }
    if (s.status !== "playing") return;
    if (s.phase === "describe" && s.turnSeat === seat) {
      const key = `${s.round}:d:${seat}`;
      if (!acted.has(key)) {
        acted.add(key);
        console.log(`[${uid}] describe seat=${seat}`);
        socket.emit("spy:describe", { text: rand(DESCRIBES) });
      }
    } else if (s.phase === "vote") {
      const key = `${s.round}:v:${seat}`;
      const me = s.seats[seat];
      if (me?.alive && s.votes[seat] === undefined && !acted.has(key)) {
        acted.add(key);
        const targets = s.seats.filter((x, i) => x && x.alive && i !== seat).map((x) => x!.seat);
        const target = targets.length ? rand(targets) : null;
        console.log(`[${uid}] vote seat=${seat} -> ${target}`);
        socket.emit("spy:vote", { target });
      }
    } else if (s.phase === "guess" && s.pendingGuessSeat === seat) {
      const key = `${s.round}:g:${seat}`;
      if (!acted.has(key)) {
        acted.add(key);
        console.log(`[${uid}] guess seat=${seat}`);
        socket.emit("spy:guess", { word: rand(GUESSES) });
      }
    }
  }

  for (const p of players) {
    p.socket = io(SERVER, {
      path: "/games/socket.io",
      transports: ["websocket"],
      extraHeaders: { cookie: `game_session=${makeToken(p.uid)}` },
    });
    p.socket.on("spy:state", (s: ClientState) => onState(s, p.uid, p.seat, p.socket));
  }

  await Promise.all(players.map((p) => waitConnect(p.socket)));
  console.log("all connected");

  for (const p of players) {
    const ack = await emitAck(p.socket, "spy:join", {});
    if (ack.error) throw new Error(`join failed ${p.uid}: ${ack.error}`);
  }
  console.log("all joined");

  for (const p of players) {
    const ack = await emitAck(p.socket, "spy:take-seat", { seat: p.seat });
    if (ack.error) throw new Error(`take-seat failed ${p.uid}: ${ack.error}`);
  }
  console.log("all seated");

  const startAck = await emitAck(players[0].socket, "spy:start", {});
  if (startAck.error) throw new Error(`start failed: ${startAck.error}`);
  console.log("game started");

  const pingTimer = setInterval(() => {
    for (const p of players) p.socket.emit("spy:ping", {});
  }, 1000);

  const final = await finished;
  clearTimeout(timer);
  clearInterval(pingTimer);

  console.log("finished, winner =", final.winner);
  if (final.status !== "finished") throw new Error("最终状态不是 finished");
  if (final.winner !== null && !final.settle) throw new Error("非平局但缺少 settle");
  console.log("✅ SPY E2E PASS");
  for (const p of players) p.socket.disconnect();
  process.exit(0);
}

main().catch((err) => {
  console.error("❌ SPY E2E FAIL:", err instanceof Error ? err.message : err);
  process.exit(1);
});
