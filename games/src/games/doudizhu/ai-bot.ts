import type { Card } from "./cards";
import { analyze, canBeat, HAND_TYPE_LABEL, sortCards } from "./cards";
import { rankLabel } from "./card-view";
import type { BidAction, DdzState } from "./protocol";
import { playerAtSeat } from "./protocol";

const BASE_URL = () => (process.env.DDZ_AI_BASE_URL ?? "").replace(/\/+$/, "");
const API_KEY = () => process.env.DDZ_AI_API_KEY ?? "";
const MODEL = () => process.env.DDZ_AI_MODEL ?? "";
const TIMEOUT_MS = 8_000;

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
        // DeepSeek v4 思考模型不支持强制 tool_choice，需显式关闭思考模式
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

function situationText(state: DdzState, seat: number): string {
  const me = playerAtSeat(state, seat);
  const isLandlord = state.landlordSeat === seat;
  const others = [1, 2].map((d) => {
    const p = playerAtSeat(state, (seat + d) % 3);
    const role = state.landlordSeat !== null && (seat + d) % 3 === state.landlordSeat ? "地主" : "农民";
    const rel = d === 1 ? "下家" : "上家";
    return `${rel} ${p?.name ?? "?"}(${role})剩${p ? state.hands[p.userId]?.length ?? 0 : 0}张`;
  });
  const mate =
    !isLandlord && state.landlordSeat !== null
      ? `，你的农民队友是${[1, 2].map((d) => playerAtSeat(state, (seat + d) % 3)).find((p) => p && p.seat !== state.landlordSeat)?.name ?? "?"}`
      : "";
  return `你的身份:${isLandlord ? "地主" : "农民"}${mate}\n你的身份座位剩牌:${me?.name ?? "?"}(你)剩${me ? state.hands[me.userId]?.length ?? 0 : 0}张,${others.join(",")}\n当前倍数:x${state.multiplier}`;
}

export async function decideBidAI(state: DdzState, seat: number, fallback: () => BidAction): Promise<BidAction> {
  if (!configured()) return fallback();
  const me = playerAtSeat(state, seat);
  if (!me) return fallback();
  const hand = state.hands[me.userId] ?? [];
  const phase =
    state.bidFinalSeat != null
      ? "已有人叫过且被抢过，现在轮到你做最后一次抢庄决策"
      : state.candidateSeat === null
        ? "还没有人叫地主"
        : "已有人叫地主";
  const result = await callTool(
    [
      { role: "system", content: "你是斗地主 AI，只通过工具调用返回决策，不要输出任何其他内容。" },
      {
        role: "user",
        content: `三人斗地主叫地主阶段。你的手牌:${handText(hand)}。局面:${phase}。规则:叫地主后拿3张底牌单挑另外两家;抢地主倍数x2。手牌强(王/2/炸弹多)再叫或抢。请调用 bid 工具给出决策。`,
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
    : `要压的牌:${playerAtSeat(state, state.lastHand!.seat)?.name ?? "?"}出的${HAND_TYPE_LABEL[state.lastHand!.type]}:${handText(state.lastHand!.cards)}`;
  const bottomText = isLandlord ? `\n底牌:${handText(state.bottom)}` : "";
  const result = await callTool(
    [
      { role: "system", content: "你是斗地主 AI，只通过工具调用返回决策，不要输出任何其他内容。" },
      {
        role: "user",
        content: `三人斗地主。${situationText(state, seat)}${bottomText}\n你的手牌:${handText(hand)}\n${targetText}\n牌型:单张/对子/三张/三带一/三带二/顺子(>=5张)/连对/飞机/四带二/炸弹/火箭;跟牌必须同牌型且更大,炸弹火箭可压任意牌。请调用 play_cards 工具出牌,cards 用点数标签(3~10,J,Q,K,A,2,小王,大王);${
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
  const played = analyze(cards);
  if (!played) return fallback();
  if (!free && state.lastHand && !canBeat(played, state.lastHand)) return fallback();
  return cards;
}
