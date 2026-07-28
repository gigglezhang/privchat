// 牌编码: 花色前缀 S/H/C/D + 点数 "3".."10","J","Q","K","A","2"; 小王 "XJ", 大王 "BJ"
export type Card = string;

export type HandTypeName =
  | "single"
  | "pair"
  | "triple"
  | "triple_single"
  | "triple_pair"
  | "straight"
  | "pair_straight"
  | "plane"
  | "plane_single"
  | "plane_pair"
  | "four_two"
  | "four_two_pair"
  | "bomb"
  | "rocket";

export type Hand = {
  type: HandTypeName;
  main: number; // 比较用主点数
  len: number; // 总张数
  cards: Card[];
};

const RANK_LABEL: Record<string, number> = {
  "3": 3, "4": 4, "5": 5, "6": 6, "7": 7, "8": 8, "9": 9, "10": 10,
  J: 11, Q: 12, K: 13, A: 14, "2": 15,
};

export function rankOf(card: Card): number {
  if (card === "XJ") return 16;
  if (card === "BJ") return 17;
  return RANK_LABEL[card.slice(1)] ?? 0;
}

export function suitOf(card: Card): string {
  if (card === "XJ" || card === "BJ") return "";
  return card[0];
}

export function newDeck(): Card[] {
  const ranks = ["3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A", "2"];
  const suits = ["S", "H", "C", "D"];
  const deck: Card[] = [];
  for (const r of ranks) for (const s of suits) deck.push(`${s}${r}`);
  deck.push("XJ", "BJ");
  return deck;
}

export function shuffle<T>(arr: T[], rng: () => number = Math.random): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function deal(rng?: () => number): { hands: [Card[], Card[], Card[]]; bottom: Card[] } {
  const deck = shuffle(newDeck(), rng);
  const hands: [Card[], Card[], Card[]] = [
    sortCards(deck.slice(0, 17)),
    sortCards(deck.slice(17, 34)),
    sortCards(deck.slice(34, 51)),
  ];
  return { hands, bottom: deck.slice(51) };
}

export function sortCards(cards: Card[]): Card[] {
  return [...cards].sort((a, b) => rankOf(b) - rankOf(a));
}

function countRanks(cards: Card[]): Map<number, number> {
  const m = new Map<number, number>();
  for (const c of cards) {
    const r = rankOf(c);
    m.set(r, (m.get(r) ?? 0) + 1);
  }
  return m;
}

// 在 counts 中找 length 个连续点数序列(<=14); exact=true 要求计数恰为 n, 否则至少 n
function findSequences(counts: Map<number, number>, n: number, length: number, exact = true): number[][] {
  const ranks = [...counts.entries()]
    .filter(([, c]) => (exact ? c === n : c >= n))
    .map(([r]) => r)
    .filter((r) => r <= 14);
  const set = new Set(ranks);
  const out: number[][] = [];
  for (const r of ranks) {
    if (set.has(r - 1)) continue;
    const seq = [r];
    while (set.has(seq[seq.length - 1] + 1)) seq.push(seq[seq.length - 1] + 1);
    for (let i = 0; i + length <= seq.length; i++) out.push(seq.slice(i, i + length));
  }
  return out;
}

export function analyze(cards: Card[]): Hand | null {
  const len = cards.length;
  if (len === 0) return null;
  const counts = countRanks(cards);
  const entries = [...counts.entries()].sort((a, b) => a[0] - b[0]);
  const sorted = sortCards(cards);
  const hand = (type: HandTypeName, main: number): Hand => ({ type, main, len, cards: sorted });

  if (len === 1) return hand("single", entries[0][0]);

  if (len === 2) {
    if (counts.has(16) && counts.has(17)) return hand("rocket", 17);
    if (entries.length === 1) return hand("pair", entries[0][0]);
    return null;
  }

  if (len === 3) {
    if (entries.length === 1) return hand("triple", entries[0][0]);
    return null;
  }

  if (len === 4) {
    if (entries.length === 1) return hand("bomb", entries[0][0]);
    const triple = entries.find(([, c]) => c === 3);
    if (triple) return hand("triple_single", triple[0]);
    return null;
  }

  if (len === 5) {
    const triple = entries.find(([, c]) => c === 3);
    const pair = entries.find(([, c]) => c === 2);
    if (triple && pair) return hand("triple_pair", triple[0]);
    if (entries.every(([r, c]) => c === 1 && r <= 14) && entries[4][0] - entries[0][0] === 4) {
      return hand("straight", entries[4][0]);
    }
    return null;
  }

  // len >= 6
  const allOnes = entries.every(([, c]) => c === 1);
  if (allOnes && len >= 5 && entries[entries.length - 1][0] <= 14 && entries[entries.length - 1][0] - entries[0][0] === len - 1) {
    return hand("straight", entries[entries.length - 1][0]);
  }

  const allTwos = entries.every(([, c]) => c === 2);
  if (allTwos && len >= 6 && len % 2 === 0 && entries[entries.length - 1][0] <= 14 && entries[entries.length - 1][0] - entries[0][0] === len / 2 - 1) {
    return hand("pair_straight", entries[entries.length - 1][0]);
  }

  // 飞机系列: k 个连续三条(<=14)
  if (len % 3 === 0 || len % 4 === 0 || len % 5 === 0) {
    for (const k of [len / 5, len / 4, len / 3]) {
      if (!Number.isInteger(k) || k < 2) continue;
      const seqs = findSequences(counts, 3, k);
      for (const seq of seqs) {
        const body = new Set(seq);
        const wings = entries.filter(([r]) => !body.has(r));
        const wingCount = wings.reduce((s, [, c]) => s + c, 0);
        if (len === 3 * k && wingCount === 0) return hand("plane", seq[k - 1]);
        if (len === 4 * k && wingCount === k && wings.every(([, c]) => c <= 2)) {
          return hand("plane_single", seq[k - 1]);
        }
        if (len === 5 * k && wingCount === 2 * k && wings.every(([, c]) => c === 2)) {
          return hand("plane_pair", seq[k - 1]);
        }
      }
    }
  }

  // 四带二
  const four = entries.find(([, c]) => c === 4);
  if (four) {
    const rest = entries.filter(([r]) => r !== four[0]);
    const restCount = rest.reduce((s, [, c]) => s + c, 0);
    if (len === 6 && restCount === 2 && rest.every(([, c]) => c <= 2)) return hand("four_two", four[0]);
    if (len === 8 && restCount === 4 && rest.every(([, c]) => c === 2)) return hand("four_two_pair", four[0]);
  }

  return null;
}

export function canBeat(a: Hand, b: Hand): boolean {
  if (a.type === "rocket") return b.type !== "rocket";
  if (b.type === "rocket") return false;
  if (a.type === "bomb") return b.type !== "bomb" || a.main > b.main;
  if (b.type === "bomb") return false;
  return a.type === b.type && a.len === b.len && a.main > b.main;
}

export function removeCards(hand: Card[], cards: Card[]): Card[] {
  const rest = [...hand];
  for (const c of cards) {
    const i = rest.indexOf(c);
    if (i === -1) return [];
    rest.splice(i, 1);
  }
  return rest;
}

function cardsOfRank(hand: Card[], rank: number): Card[] {
  return hand.filter((c) => rankOf(c) === rank);
}

// 在手牌中找能压过 target 的最小牌型; target 为 null 时返回 null(由调用方决定首出)
export function findBeat(hand: Card[], target: Hand): Card[] | null {
  const counts = countRanks(hand);
  const byCount = (n: number) =>
    [...counts.entries()].filter(([r, c]) => c >= n && r <= 14).map(([r]) => r).sort((a, b) => a - b);

  const bomb = (): Card[] | null => {
    const rank = [...counts.entries()].filter(([, c]) => c === 4).map(([r]) => r).sort((a, b) => a - b)[0];
    if (rank !== undefined) return cardsOfRank(hand, rank);
    if (counts.has(16) && counts.has(17)) return ["XJ", "BJ"];
    return null;
  };

  const t = target;
  switch (t.type) {
    case "single": {
      const r = [...counts.entries()].filter(([x]) => x > t.main).map(([x]) => x).sort((a, b) => a - b)[0];
      if (r !== undefined) return [cardsOfRank(hand, r)[0]];
      return bomb();
    }
    case "pair": {
      const r = [...counts.entries()].filter(([x, c]) => x > t.main && c >= 2 && x <= 15).map(([x]) => x).sort((a, b) => a - b)[0];
      if (r !== undefined) return cardsOfRank(hand, r).slice(0, 2);
      return bomb();
    }
    case "triple":
    case "triple_single":
    case "triple_pair": {
      const r = byCount(3).find((x) => x > t.main);
      if (r === undefined) return bomb();
      const body = cardsOfRank(hand, r).slice(0, 3);
      if (t.type === "triple") return body;
      const rest = removeCards(hand, body);
      const exclude = new Set([r]);
      if (t.type === "triple_single") {
        const wing = pickLowestSinglesFrom(rest, exclude, 1);
        return wing ? [...body, ...wing] : bomb();
      }
      const wing = pickLowestPairsFrom(rest, exclude, 1);
      return wing ? [...body, ...wing] : bomb();
    }
    case "straight": {
      const seqs = findSequences(counts, 1, t.len, false).filter((s) => s[t.len - 1] > t.main);
      const seq = seqs.sort((a, b) => a[t.len - 1] - b[t.len - 1])[0];
      if (seq) return seq.map((r) => cardsOfRank(hand, r)[0]);
      return bomb();
    }
    case "pair_straight": {
      const need = t.len / 2;
      const seqs = findSequences(counts, 2, need, false).filter((s) => s[need - 1] > t.main);
      const seq = seqs.sort((a, b) => a[need - 1] - b[need - 1])[0];
      if (seq) return seq.flatMap((r) => cardsOfRank(hand, r).slice(0, 2));
      return bomb();
    }
    case "plane":
    case "plane_single":
    case "plane_pair": {
      const k = t.type === "plane" ? t.len / 3 : t.type === "plane_single" ? t.len / 4 : t.len / 5;
      const seqs = findSequences(counts, 3, k, false).filter((s) => s[k - 1] > t.main);
      const seq = seqs.sort((a, b) => a[k - 1] - b[k - 1])[0];
      if (!seq) return bomb();
      const body = seq.flatMap((r) => cardsOfRank(hand, r).slice(0, 3));
      if (t.type === "plane") return body;
      const rest = removeCards(hand, body);
      const exclude = new Set(seq);
      if (t.type === "plane_single") {
        const wings = pickLowestSinglesFrom(rest, exclude, k);
        return wings ? [...body, ...wings] : bomb();
      }
      const wings = pickLowestPairsFrom(rest, exclude, k);
      return wings ? [...body, ...wings] : bomb();
    }
    case "four_two":
    case "four_two_pair": {
      const r = [...counts.entries()].filter(([x, c]) => x > t.main && c === 4).map(([x]) => x).sort((a, b) => a - b)[0];
      if (r === undefined) return bomb();
      const body = cardsOfRank(hand, r);
      const rest = removeCards(hand, body);
      const exclude = new Set([r]);
      if (t.type === "four_two") {
        const wings = pickLowestSinglesFrom(rest, exclude, 2);
        return wings ? [...body, ...wings] : bomb();
      }
      const wings = pickLowestPairsFrom(rest, exclude, 2);
      return wings ? [...body, ...wings] : bomb();
    }
    case "bomb": {
      const r = [...counts.entries()].filter(([x, c]) => x > t.main && c === 4).map(([x]) => x).sort((a, b) => a - b)[0];
      if (r !== undefined) return cardsOfRank(hand, r);
      if (counts.has(16) && counts.has(17)) return ["XJ", "BJ"];
      return null;
    }
    case "rocket":
      return null;
  }

  function pickLowestSinglesFrom(pool: Card[], exclude: Set<number>, n: number): Card[] | null {
    const pc = countRanks(pool);
    const out: Card[] = [];
    const ranks = [...pc.entries()].filter(([r]) => !exclude.has(r)).sort((a, b) => a[0] - b[0]);
    for (const [r, c] of ranks) {
      const avail = cardsOfRank(pool, r);
      const take = Math.min(c, n - out.length);
      out.push(...avail.slice(0, take));
      if (out.length === n) return out;
    }
    return null;
  }

  function pickLowestPairsFrom(pool: Card[], exclude: Set<number>, n: number): Card[] | null {
    const pc = countRanks(pool);
    const out: Card[] = [];
    const ranks = [...pc.entries()].filter(([r, c]) => !exclude.has(r) && c >= 2 && r <= 15).sort((a, b) => a[0] - b[0]);
    for (const [r] of ranks) {
      out.push(...cardsOfRank(pool, r).slice(0, 2));
      if (out.length === 2 * n) return out;
    }
    return null;
  }
}

// 托管自动出牌: 自由出牌出最小单张; 跟牌找最小能压的, 压不了返回 null(不出)
export function autoPlay(hand: Card[], target: Hand | null): Card[] | null {
  if (!target) {
    const sorted = sortCards(hand);
    return [sorted[sorted.length - 1]];
  }
  return findBeat(hand, target);
}

export function hasCards(hand: Card[], cards: Card[]): boolean {
  return removeCards(hand, cards).length === hand.length - cards.length && cards.length > 0;
}

export const HAND_TYPE_LABEL: Record<HandTypeName, string> = {
  single: "单张",
  pair: "对子",
  triple: "三不带",
  triple_single: "三带一",
  triple_pair: "三带二",
  straight: "顺子",
  pair_straight: "连对",
  plane: "飞机",
  plane_single: "飞机带单",
  plane_pair: "飞机带对",
  four_two: "四带二",
  four_two_pair: "四带二对",
  bomb: "炸弹",
  rocket: "王炸",
};
