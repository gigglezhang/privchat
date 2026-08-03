import type { SpyPlayer, SpyState, SpyWords } from "./protocol";
import { MAX_SEATS, playerAtSeat } from "./protocol";
import { normalizeGuess } from "./words";
import { loadRecentWords, pushRecentWord, recentWordKey } from "./store";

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
  parse: (args: unknown) => T | null,
  temperature = 0.3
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
        temperature,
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
  const lines = h.map((e) => `第${e.round}轮 座位${e.seat}：${e.text || "（跳过）"}`);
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

const WORD_THEMES = [
  "水果",
  "蔬菜",
  "甜品或饮品",
  "动物",
  "昆虫",
  "花卉或植物",
  "交通工具",
  "文具或办公用品",
  "家具",
  "家用电器",
  "厨房用品",
  "衣物或配饰",
  "运动项目",
  "乐器",
  "天气或自然现象",
  "地形或景观",
  "职业",
  "公共场所",
  "节日或习俗",
  "玩具",
];

export async function genWordPairAI(): Promise<SpyWords | null> {
  if (!configured()) return null;
  const recent = await loadRecentWords();
  const avoid = recent.length > 0 ? `\n以下词对最近已被使用，务必避开并换全新的：${recent.map((k) => k.replace("|", "/")).join("、")}。` : "";
  let fallback: SpyWords | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const theme = WORD_THEMES[Math.floor(Math.random() * WORD_THEMES.length)];
    const pair = await callTool(
      [
        { role: "system", content: "你是谁是卧底出题官，通过工具调用返回词对，不要输出其他内容。" },
        {
          role: "user",
          content: `你是谁是卧底出题官，生成一对相近但不同的中文词（如 苹果/雪梨、地铁/公交），主题围绕「${theme}」，每词 2~6 字，两词长度尽量接近，不要生僻词、不要单字，题材要多样化、不要总用同一对。${avoid}请调用 word_pair 工具。`,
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
        if (!c || !u || c === u || c.length < 2 || u.length < 2 || c.length > 8 || u.length > 8) return null;
        return { civilian: c, undercover: u };
      },
      1.0
    );
    if (!pair) continue;
    if (!recent.includes(recentWordKey(pair.civilian, pair.undercover))) {
      await pushRecentWord(pair.civilian, pair.undercover);
      return pair;
    }
    fallback = pair;
  }
  if (fallback) {
    await pushRecentWord(fallback.civilian, fallback.undercover);
    return fallback;
  }
  return null;
}

const PERSONALITIES = [
  "你说话简洁直白，喜欢用短句，偶尔带点幽默。",
  "你说话比较文艺，喜欢用比喻和联想来描述。",
  "你是个话痨，描述时会多说一些细节和感受。",
  "你性格谨慎，描述偏保守模糊，不会说得太具体。",
  "你思维跳跃，喜欢从冷门角度切入描述。",
  "你是个急性子，说话很口语化，像跟朋友聊天。",
  "你逻辑性强，喜欢从功能、用途等理性角度描述。",
  "你感性细腻，喜欢从个人体验和情感角度描述。",
  "你爱抬杠，描述时喜欢反向思考、提出不同看法。",
];

export async function decideDescribeAI(state: SpyState, seat: number): Promise<string | null> {
  if (!configured()) return null;
  const me = playerAtSeat(state, seat);
  if (!me) return null;
  const word = wordOf(state, me);
  const wordText = word ? `你的词：${word}` : "你是白板，没有词，要假装知道词并描述得模糊";
  const personality = PERSONALITIES[seat % PERSONALITIES.length];
  for (let attempt = 0; attempt < 2; attempt++) {
    const text = await callTool(
      [
        { role: "system", content: "你是谁是卧底高手AI，擅长推理与伪装。通过工具调用返回决策，不要输出其他内容。" },
        {
          role: "user",
          content: `谁是卧底游戏。${wordText}（只有你自己知道自己的词）。\n你的性格：${personality}\n${historyText(state)}\n\n策略:\n1. 不要重复别人或自己之前说过的描述角度，换一个新颖且合理的切入点。\n2. 若多数人的描述与你的词高度吻合，你大概率是平民，正常描述即可。\n3. 若大家的描述与你的词差异明显，你很可能是卧底——此时要伪装:往大家描述的共同特征方向靠拢，说得模糊圆滑；切勿直接说出你猜测的别人的词，也别暴露自己的词。\n4. 先在 reasoning 里简要分析局面(大家的特征/你是否可能是卧底/如何伪装)，再在 text 给出一句不超过30字的自然中文描述，用你的性格风格说话，严禁发言中包含原词的任何字。\n请调用 describe 工具。`,
        },
      ],
      {
        name: "describe",
        description: "谁是卧底发言:先内部推理再给出一句描述",
        parameters: {
          type: "object",
          properties: {
            reasoning: { type: "string", description: "内部分析:大家描述的特征、你的词是否吻合、你是否可能是卧底、本轮如何伪装或描述" },
            text: { type: "string", description: "你这轮的描述，不超过30字，严禁包含原词的任何字" },
          },
          required: ["reasoning", "text"],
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
    if (text && (!word || !normalizeGuess(text).includes(normalizeGuess(word)))) return text;
  }
  return null;
}

export async function decideVoteAI(state: SpyState, seat: number): Promise<number | null> {
  if (!configured()) return null;
  const me = playerAtSeat(state, seat);
  if (!me) return null;
  return callTool(
    [
      { role: "system", content: "你是谁是卧底高手AI，擅长从发言推理卧底。通过工具调用返回决策，不要输出其他内容。" },
      {
        role: "user",
        content: `谁是卧底游戏。${historyText(state)}\n存活玩家:\n${aliveText(state, seat)}\n\n策略:\n1. 关注描述内容是否与词对的逻辑特征矛盾（如描述了不属于该词的特征），而非仅仅"风格不同"或"表达习惯不同"。\n2. 表达风格、用词习惯、描述角度的差异不能作为判断卧底的依据——不同人天然有不同表达方式。\n3. 不要因为某个人与"多数人"不同就投他。多数人也可能集体误判，独立思考比跟风更重要。\n4. 真正可疑的信号：描述与已知特征逻辑矛盾、过度模糊回避细节、刻意迎合他人描述。\n5. 先在 reasoning 里逐一分析各玩家描述的逻辑合理性，再在 target 投出一个存活玩家座位号；无法判断可弃票(null)；不能投自己。\n请调用 vote 工具。`,
      },
    ],
    {
      name: "vote",
      description: "谁是卧底投票:先内部推理再投出疑似卧底的存活玩家，弃票传 null",
      parameters: {
        type: "object",
        properties: {
          reasoning: { type: "string", description: "内部分析:逐一评估各玩家描述的逻辑合理性，而非风格差异" },
          target: { type: ["number", "null"], description: "投出的存活玩家座位号，弃票传 null" },
        },
        required: ["reasoning", "target"],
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
