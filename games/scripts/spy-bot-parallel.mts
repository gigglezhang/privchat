import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { ClientState } from "../src/games/spy/protocol";

function loadEnv(): void {
  const path = fileURLToPath(new URL("../.env", import.meta.url));
  let raw = "";
  try {
    raw = readFileSync(path, "utf8");
  } catch {
    return;
  }
  for (const line of raw.split("\n")) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const eq = t.indexOf("=");
    if (eq <= 0) continue;
    const key = t.slice(0, eq).trim();
    let val = t.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = val;
  }
}
loadEnv();

const { io } = await import("socket.io-client");
const { issueGameSession } = await import("../src/lib/ticket");
const { createSpyState } = await import("../src/games/spy/store");

const SERVER = process.env.GAMES_URL ?? "http://localhost:3100";
const TIMEOUT_MS = 300_000;

const gameId = `e2e-spybot-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const cid = `cid-${gameId}`;
const HUMAN = "h1";
const HUMAN_SEAT = 0;
const BOT_SEATS = [1, 2, 3];

console.log("SPY BOT PARALLEL VOTE 实测：1 真人 + 3 AI 人机，测量投票阶段各人机落票时间差。");
console.log("SERVER =", SERVER, "gameId =", gameId);

function makeToken(uid: string, name: string): string {
  return issueGameSession(
    { uid, cid, gameId, sid: HUMAN, gameType: "spy", name, avatarUrl: null },
    3600 * 1000
  );
}

const DESCRIBE_POOL = [
  "它在我的生活里挺常见的",
  "我一般从外观就能认出来",
  "这东西给人的感觉比较日常",
  "很多人应该都接触过它",
  "我觉得它有自己的特点",
  "平时用到的机会不算少",
  "它通常有固定的形态",
  "大家对它应该不会陌生",
];

function norm(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, "");
}

type Ack = { ok?: boolean; error?: string; state?: ClientState; word?: string | null };

async function main() {
  const socket = io(SERVER, {
    path: "/games/socket.io",
    transports: ["websocket"],
    extraHeaders: { cookie: `game_session=${makeToken(HUMAN, "真人玩家")}` },
  });
  const connected = new Promise<void>((res, rej) => {
    socket.on("connect", () => res());
    socket.on("connect_error", (e) => rej(e));
  });
  const emitAck = (event: string, payload: unknown): Promise<Ack> =>
    new Promise((resolve) => socket.emit(event, payload, (ack: Ack) => resolve(ack ?? {})));

  await createSpyState({
    gameId,
    conversationId: cid,
    starterId: HUMAN,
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

  let myWord: string | null = null;
  let votePhaseStart: number | null = null;
  const botVotes = new Map<number, number>();
  const described = new Set<number>();
  let humanVoted = false;
  let done = false;

  let resolveDone!: () => void;
  const donePromise = new Promise<void>((res) => (resolveDone = res));
  const hardTimer = setTimeout(() => {
    if (!done) {
      console.error(`超时（${TIMEOUT_MS}ms），已收集 bot 投票 ${botVotes.size}/${BOT_SEATS.length}`);
      finish(1);
    }
  }, TIMEOUT_MS);

  function finish(code: number): void {
    if (done) return;
    done = true;
    clearTimeout(hardTimer);
    try {
      socket.disconnect();
    } catch {}
    process.exit(code);
  }

  function report(): void {
    const times = [...botVotes.entries()].sort((a, b) => a[1] - b[1]);
    const first = times[0][1];
    const last = times[times.length - 1][1];
    const spread = last - first;
    console.log("\n=== 投票阶段计时结果 ===");
    if (votePhaseStart) console.log(`vote 阶段开始 -> 首票: ${first - votePhaseStart}ms`);
    for (const [seat, t] of times) {
      console.log(`  bot seat=${seat} 落票于 ${votePhaseStart ? `+${t - votePhaseStart}ms` : String(t)}`);
    }
    console.log(`落票时间跨度 (max-min): ${spread}ms`);
    console.log(
      spread < 6000
        ? "✅ 判定：并行（多个人机 LLM 同时进行，落票集中在很短的窗口内）"
        : "⚠️ 判定：疑似串行（落票间隔累加，跨度接近 N×单次 LLM 耗时）"
    );
  }

  function pickDescribe(): string {
    const w = myWord ? norm(myWord) : "";
    for (const phrase of DESCRIBE_POOL) {
      if (!w || !norm(phrase).includes(w)) return phrase;
    }
    return "这个东西挺常见的";
  }

  socket.on("connect_error", (e) => {
    console.error("connect_error:", e.message);
    finish(1);
  });

  socket.on("spy:action", (a: { kind: string; seat: number }) => {
    if (a.kind !== "vote") return;
    if (BOT_SEATS.includes(a.seat) && !botVotes.has(a.seat)) {
      botVotes.set(a.seat, Date.now());
      console.log(`[action] bot seat=${a.seat} 已落票 (第 ${botVotes.size}/${BOT_SEATS.length} 个)`);
      if (botVotes.size === BOT_SEATS.length) {
        report();
        resolveDone();
      }
    }
  });

  socket.on("spy:state", (s: ClientState) => {
    if (s.status !== "playing") return;
    if (s.phase === "vote" && votePhaseStart === null) {
      votePhaseStart = Date.now();
      console.log("[phase] 进入 vote 阶段，开始计时");
    }
    if (s.phase === "describe" && s.turnSeat === HUMAN_SEAT && !described.has(s.round)) {
      described.add(s.round);
      const text = pickDescribe();
      console.log(`[human] describe: "${text}" (我的词=${myWord ?? "白板"})`);
      void emitAck("spy:describe", { text }).then((ack) => {
        if (ack.error) {
          console.error("[human] describe 被拒:", ack.error, "→ 用兜底句重试");
          described.delete(s.round);
          void emitAck("spy:describe", { text: "这个东西挺常见的" });
        }
      });
    } else if (s.phase === "vote" && !humanVoted && s.votes[HUMAN_SEAT] === undefined) {
      humanVoted = true;
      const target = BOT_SEATS[0];
      console.log(`[human] vote -> ${target}`);
      void emitAck("spy:vote", { target });
    }
  });

  await connected;
  console.log("connected");

  const joinAck = await emitAck("spy:join", {});
  if (joinAck.error) throw new Error(`join failed: ${joinAck.error}`);
  myWord = joinAck.word ?? null;
  console.log("joined, my word =", myWord ?? "(白板)");

  const seatAck = await emitAck("spy:take-seat", { seat: HUMAN_SEAT });
  if (seatAck.error) throw new Error(`take-seat failed: ${seatAck.error}`);

  for (const seat of BOT_SEATS) {
    const ack = await emitAck("spy:add-bot", { seat, level: "ai" });
    if (ack.error) throw new Error(`add-bot seat=${seat} failed: ${ack.error}`);
  }
  console.log("added bots:", BOT_SEATS.join(","));

  const startAck = await emitAck("spy:start", {});
  if (startAck.error) throw new Error(`start failed: ${startAck.error}`);
  console.log("game started");

  const pingTimer = setInterval(() => socket.emit("spy:ping", {}), 1000);

  await donePromise;
  clearInterval(pingTimer);
  finish(0);
}

main().catch((err) => {
  console.error("❌ FAIL:", err instanceof Error ? err.message : err);
  process.exit(1);
});
