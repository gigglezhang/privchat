import type { SpyPlayer, SpyState, SpyWords } from "./protocol";
import { MAX_SEATS, playerAtSeat } from "./protocol";

const BASE_URL = () => (process.env.SPY_AI_BASE_URL ?? process.env.DDZ_AI_BASE_URL ?? "").replace(/\/+$/, "");
const API_KEY = () => process.env.SPY_AI_API_KEY ?? process.env.DDZ_AI_API_KEY ?? "";
const MODEL = () => process.env.SPY_AI_MODEL ?? process.env.DDZ_AI_MODEL ?? "";
const TIMEOUT_MS = 12_000;

let warned = false;

export function aiConfigured(): boolean {
  return !!(BASE_URL() && API_KEY() && MODEL());
}

function configured(): boolean {
  const ok = aiConfigured();
  if (!ok && !warned) {
    warned = true;
    console.warn("[spy-ai] SPY_AI_/DDZ_AI_ BASE_URL/API_KEY/MODEL 未配置，AI 人机降级");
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
      console.error("[spy-ai] http", res.status, await res.text().catch(() => ""));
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
    console.error("[spy-ai] call failed:", err instanceof Error ? err.message : err);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function wordOf(state: SpyState, p: SpyPlayer): string | null {
  if (!state.words) return null;
  if (p.role === "civilian") return state.words.civilian;
  if (p.role === "undercover") return state.words.undercover;
  return null;
}

function historyText(state: SpyState): string {
  const h = state.history ?? [];
  if (h.length === 0) return "公开发言史:（暂无发言）";
  const lines = h.map((e) => `座位${e.seat}：${e.text || "（跳过）"}`);
  return `公开发言史:\n${lines.join("\n")}`;
}

function aliveText(state: SpyState, seat: number): string {
  const lines: string[] = [];
  for (let s = 0; s < MAX_SEATS; s++) {
    const p = playerAtSeat(state, s);
    if (!p || !p.alive) continue;
    lines.push(s === seat ? `座位${s}：${p.name}（你）` : `座位${s}：${p.name}`);
  }
  return lines.join("\n");
}

export async function genWordPairAI(): Promise<SpyWords | null> {
  if (!configured()) return null;
  return callTool(
    [
      { role: "system", content: "你是谁是卧底出题官，通过工具调用返回词对，不要输出其他内容。" },
      {
        role: "user",
        content:
          "你是谁是卧底出题官，生成一对相近但不同的中文词（如 苹果/梨、地铁/公交），两词长度尽量接近，不要生僻词。请调用 word_pair 工具。",
      },
    ],
    {
      name: "word_pair",
      description: "生成一对相近但不同的中文词，civilian 为平民词，undercover 为卧底词",
      parameters: {
        type: "object",
        properties: { civilian: { type: "string" }, undercover: { type: "string" } },
        required: ["civilian", "undercover"],
      },
    },
    (args) => {
      const a = args as { civilian?: unknown; undercover?: unknown };
      if (typeof a.civilian !== "string" || typeof a.undercover !== "string") return null;
      const c = a.civilian.trim();
      const u = a.undercover.trim();
      if (!c || !u || c === u || c.length > 8 || u.length > 8) return null;
      return { civilian: c, undercover: u };
    }
  );
}

export async function decideDescribeAI(state: SpyState, seat: number): Promise<string | null> {
  if (!configured()) return null;
  const me = playerAtSeat(state, seat);
  if (!me) return null;
  const word = wordOf(state, me);
  const wordText = word ? `你的词：${word}` : "你是白板，没有词，要假装知道词并描述得模糊";
  return callTool(
    [
      { role: "system", content: "你是谁是卧底玩家AI，通过工具调用返回决策，不要输出其他内容。" },
      {
        role: "user",
        content: `谁是卧底游戏。${wordText}。${historyText(state)}\n用一句不超过30字的中文描述你的词，不能直接说出原词，要模糊避免暴露。请调用 describe 工具给出描述。`,
      },
    ],
    {
      name: "describe",
      description: "用一句话描述你的词",
      parameters: {
        type: "object",
        properties: { text: { type: "string" } },
        required: ["text"],
      },
    },
    (args) => {
      const t = (args as { text?: unknown })?.text;
      if (typeof t !== "string") return null;
      const trimmed = t.trim();
      if (!trimmed || trimmed.length > 100) return null;
      return trimmed;
    }
  );
}

export async function decideVoteAI(state: SpyState, seat: number): Promise<number | null> {
  if (!configured()) return null;
  const me = playerAtSeat(state, seat);
  if (!me) return null;
  return callTool(
    [
      { role: "system", content: "你是谁是卧底玩家AI，通过工具调用返回决策，不要输出其他内容。" },
      {
        role: "user",
        content: `谁是卧底游戏。${historyText(state)}\n存活玩家:\n${aliveText(state, seat)}\n根据发言推理谁最可能是卧底，投出一个存活玩家座位号；无法判断可弃票(null)；不能投自己。请调用 vote 工具。`,
      },
    ],
    {
      name: "vote",
      description: "投票选出疑似卧底的存活玩家座位号，弃票传 null",
      parameters: {
        type: "object",
        properties: { target: { type: ["number", "null"] } },
        required: ["target"],
      },
    },
    (args) => {
      const t = (args as { target?: unknown })?.target;
      if (t === null) return null;
      if (typeof t !== "number" || !Number.isInteger(t)) return null;
      if (t === seat) return null;
      const tp = playerAtSeat(state, t);
      if (!tp || !tp.alive) return null;
      return t;
    }
  );
}

export async function decideGuessAI(state: SpyState, seat: number): Promise<string | null> {
  if (!configured()) return null;
  return callTool(
    [
      { role: "system", content: "你是谁是卧底玩家AI，通过工具调用返回决策，不要输出其他内容。" },
      {
        role: "user",
        content: `谁是卧底游戏。${historyText(state)}\n你是白板，根据他人描述猜出平民词。请调用 guess 工具给出你猜的词。`,
      },
    ],
    {
      name: "guess",
      description: "猜出平民词",
      parameters: {
        type: "object",
        properties: { word: { type: "string" } },
        required: ["word"],
      },
    },
    (args) => {
      const w = (args as { word?: unknown })?.word;
      if (typeof w !== "string") return null;
      const trimmed = w.trim();
      if (!trimmed || trimmed.length > 8) return null;
      return trimmed;
    }
  );
}
