import type { Card } from "./cards";
import { analyze, canBeat, HAND_TYPE_LABEL, sortCards } from "./cards";
import { rankLabel } from "./card-view";
import type { BidAction, DdzState } from "./protocol";
import { playerAtSeat } from "./protocol";

const BASE_URL = () => (process.env.DDZ_AI_BASE_URL ?? "").replace(/\/+$/, "");
const API_KEY = () => process.env.DDZ_AI_API_KEY ?? "";
const MODEL = () => process.env.DDZ_AI_MODEL ?? "";
const TIMEOUT_MS = 12_000;

let warned = false;

export function aiConfigured(): boolean {
  return !!(BASE_URL() && API_KEY() && MODEL());
}

function configured(): boolean {
  const ok = aiConfigured();
  if (!ok && !warned) {
    warned = true;
    console.warn("[ddz-ai] DDZ_AI_BASE_URL/API_KEY/MODEL 未配置，AI 人机降级为简单人机");
  }
  return ok;
}

type ToolDef = { name: string; description: string; parameters: Record<string, unknown> };

async function callTool<T>(
  messages: { role: "system" | "user"; content: string }[],
  tool: ToolDef,
  parse: (args: unknown) => T | null
): Promise<T | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${BASE_URL()}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${API_KEY()}` },
      body: JSON.stringify({
        model: MODEL(),
        messages,
        tools: [{ type: "function", function: tool }],
        tool_choice: { type: "function", function: { name: tool.name } },
        temperature: 0.3,
        ...(BASE_URL().includes("deepseek") ? { thinking: { type: "disabled" } } : {}),
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      console.error("[ddz-ai] http", res.status, await res.text().catch(() => ""));
      return null;
    }
    const data = (await res.json()) as {
      choices?: { message?: { tool_calls?: { function?: { arguments?: unknown } }[]; content?: unknown } }[];
    };
    const msg = data?.choices?.[0]?.message;
    const rawArgs = msg?.tool_calls?.[0]?.function?.arguments;
    if (typeof rawArgs === "string") {
      try {
        const parsed = parse(JSON.parse(rawArgs));
        if (parsed !== null) return parsed;
      } catch {}
    }
    if (typeof msg?.content === "string") {
      const m = msg.content.match(/\{[\s\S]*\}/);
      if (m) {
        try {
          const parsed = parse(JSON.parse(m[0]));
          if (parsed !== null) return parsed;
        } catch {}
      }
    }
    return null;
  } catch (err) {
    console.error("[ddz-ai] call failed:", err instanceof Error ? err.message : err);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function handText(hand: Card[]): string {
  return sortCards(hand).map(rankLabel).join(" ");
}

function normLabel(s: string): string {
  const t = s.trim().toUpperCase();
  if (t === "XJ" || t === "小王" || t === "小JOKER" || t === "JOKER") return "小王";
  if (t === "BJ" || t === "大王" || t === "大JOKER") return "大王";
  return t;
}

function labelsToCards(hand: Card[], labels: string[]): Card[] | null {
  const pool = [...hand];
  const out: Card[] = [];
  for (const raw of labels) {
    const label = normLabel(raw);
    const i = pool.findIndex((c) => rankLabel(c) === label);
    if (i === -1) return null;
    out.push(pool[i]);
    pool.splice(i, 1);
  }
  return out;
}

function seatLabel(state: DdzState, mySeat: number, seat: number): string {
  if (seat === mySeat) return "你";
  const d = (seat - mySeat + 3) % 3;
  return d === 1 ? "下家" : "上家";
}

function roleLabel(state: DdzState, seat: number): string {
  if (state.landlordSeat === null) return "";
  return seat === state.landlordSeat ? "地主" : "农民";
}

function historyText(state: DdzState, mySeat: number): string {
  const h = state.history ?? [];
  if (h.length === 0) return "";
  const recent = h.slice(-15);
  const lines = recent.map((e) => {
    const who = seatLabel(state, mySeat, e.seat);
    const role = roleLabel(state, e.seat);
    const tag = role ? `${who}(${role})` : who;
    if (e.action === "pass") return `${tag}: 不出`;
    const cards = (e.cards ?? []).map(rankLabel).join(" ");
    const type = e.type ? HAND_TYPE_LABEL[e.type] : "";
    return `${tag}: 出${type} ${cards}`;
  });
  return `\n出牌记录(最近${recent.length}手):\n${lines.join("\n")}`;
}

function playedCardsSummary(state: DdzState, mySeat: number): string {
  const h = state.history ?? [];
  const played: Record<number, string[]> = {};
  for (const e of h) {
    if (e.action !== "play" || !e.cards) continue;
    if (!played[e.seat]) played[e.seat] = [];
    for (const c of e.cards) played[e.seat].push(rankLabel(c));
  }
  const parts = [0, 1, 2].map((seat) => {
    const label = seatLabel(state, mySeat, seat);
    const cards = played[seat];
    return `${label}[${cards ? cards.join(",") : ""}]`;
  });
  return `\n各家已出牌: ${parts.join(" ")}`;
}

function situationText(state: DdzState, seat: number): string {
  const me = playerAtSeat(state, seat);
  const isLandlord = state.landlordSeat === seat;
  const others = [1, 2].map((d) => {
    const s = (seat + d) % 3;
    const p = playerAtSeat(state, s);
    const role = roleLabel(state, s);
    const rel = d === 1 ? "下家" : "上家";
    const remaining = p ? state.hands[p.userId]?.length ?? 0 : 0;
    const urgent = remaining > 0 && remaining <= 3 ? ` ⚠剩${remaining}张` : "";
    return `${rel} ${p?.name ?? "?"}(${role})剩${remaining}张${urgent}`;
  });
  const mate =
    !isLandlord && state.landlordSeat !== null
      ? `，你的农民队友是${[1, 2].map((d) => playerAtSeat(state, (seat + d) % 3)).find((p) => p && p.seat !== state.landlordSeat)?.name ?? "?"}`
      : "";
  return `你的身份:${isLandlord ? "地主" : "农民"}${mate}\n${me?.name ?? "?"}(你)剩${me ? state.hands[me.userId]?.length ?? 0 : 0}张,${others.join(",")}\n当前倍数:x${state.multiplier}`;
}

export async function decideBidAI(state: DdzState, seat: number, fallback: () => BidAction): Promise<BidAction> {
  if (!configured()) return fallback();
  const me = playerAtSeat(state, seat);
  if (!me) return fallback();
  const hand = state.hands[me.userId] ?? [];

  const bidInfo = [0, 1, 2]
    .filter((s) => s !== seat && state.bidActions[s] !== undefined)
    .map((s) => {
      const p = playerAtSeat(state, s);
      const label = seatLabel(state, seat, s);
      const action = state.bidActions[s];
      const text = action === "call" ? "叫了地主" : action === "grab" ? "抢了地主" : "不叫";
      return `${label}${p ? `(${p.name})` : ""}: ${text}`;
    });
  const bidText = bidInfo.length > 0 ? `\n其他玩家叫牌情况: ${bidInfo.join("; ")}` : "";

  const phase =
    state.bidFinalSeat != null
      ? "已有人叫过且被抢过，现在轮到你做最后一次抢庄决策"
      : state.candidateSeat === null
        ? "还没有人叫地主"
        : "已有人叫地主";

  const result = await callTool(
    [
      { role: "system", content: "你是斗地主高手AI，根据局面通过工具调用返回决策，不要输出其他内容。" },
      {
        role: "user",
        content: `三人斗地主叫地主阶段。你的手牌:${handText(hand)}。局面:${phase}。${bidText}\n规则:叫地主后拿3张底牌单挑另外两家;抢地主倍数x2。请调用 bid 工具给出决策。`,
      },
    ],
    {
      name: "bid",
      description: "叫地主决策:call=叫地主,grab=抢地主,pass=不叫/不抢",
      parameters: {
        type: "object",
        properties: { action: { type: "string", enum: ["call", "grab", "pass"] } },
        required: ["action"],
      },
    },
    (args) => {
      const a = (args as { action?: unknown })?.action;
      return a === "call" || a === "grab" || a === "pass" ? a : null;
    }
  );
  if (!result) return fallback();
  if (result === "grab" && state.candidateSeat === null) return fallback();
  if (result === "call" && state.bidFinalSeat != null) return fallback();
  return result;
}

export async function decidePlayAI(state: DdzState, seat: number, fallback: () => Card[] | null): Promise<Card[] | null> {
  if (!configured()) return fallback();
  const me = playerAtSeat(state, seat);
  if (!me) return fallback();
  const hand = state.hands[me.userId] ?? [];
  if (hand.length === 0) return fallback();
  const free = !state.lastHand || state.lastHand.seat === seat;
  const isLandlord = state.landlordSeat === seat;
  const targetText = free
    ? "你自由出牌(首家,可以出任意合法牌型)"
    : `要压的牌:${seatLabel(state, seat, state.lastHand!.seat)}出的${HAND_TYPE_LABEL[state.lastHand!.type]}:${handText(state.lastHand!.cards)}`;
  const bottomText = isLandlord ? `\n底牌:${handText(state.bottom)}` : "";
  const history = historyText(state, seat);
  const played = playedCardsSummary(state, seat);

  const result = await callTool(
    [
      { role: "system", content: "你是斗地主高手AI，根据局面通过工具调用出牌，不要输出其他内容。" },
      {
        role: "user",
        content: `三人斗地主。${situationText(state, seat)}${bottomText}${history}${played}\n你的手牌:${handText(hand)}\n${targetText}\n牌型:单张/对子/三张/三带一/三带二/顺子(>=5张)/连对/飞机/四带二/炸弹/火箭;跟牌必须同牌型且更大,炸弹火箭可压任意牌。请调用 play_cards 工具出牌,cards 用点数标签(3~10,J,Q,K,A,2,小王,大王);${
          free ? "你必须出牌。" : "压不过或不想压就传空数组表示不出。"
        }`,
      },
    ],
    {
      name: "play_cards",
      description: "斗地主出牌,cards 为点数标签数组,空数组表示不出",
      parameters: {
        type: "object",
        properties: { cards: { type: "array", items: { type: "string" } } },
        required: ["cards"],
      },
    },
    (args) => {
      const cards = (args as { cards?: unknown })?.cards;
      if (!Array.isArray(cards) || cards.length > 20 || !cards.every((c) => typeof c === "string")) return null;
      return cards as string[];
    }
  );
  if (result === null) return fallback();
  if (result.length === 0) return free ? fallback() : null;
  const cards = labelsToCards(hand, result);
  if (!cards) return fallback();
  const playedHand = analyze(cards);
  if (!playedHand) return fallback();
  if (!free && state.lastHand && !canBeat(playedHand, state.lastHand)) return fallback();
  return cards;
}
