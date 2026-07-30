import type { SpyWords } from "./protocol";

const FALLBACK_PAIRS: { civilian: string; undercover: string; cat: string }[] = [
  { civilian: "苹果", undercover: "梨", cat: "食物" },
  { civilian: "地铁", undercover: "公交", cat: "交通" },
  { civilian: "微信", undercover: "支付宝", cat: "应用" },
  { civilian: "咖啡", undercover: "奶茶", cat: "饮品" },
  { civilian: "猫", undercover: "狗", cat: "动物" },
  { civilian: "篮球", undercover: "足球", cat: "运动" },
  { civilian: "冰箱", undercover: "空调", cat: "家电" },
  { civilian: "老师", undercover: "教授", cat: "人物" },
  { civilian: "医生", undercover: "护士", cat: "人物" },
  { civilian: "火车", undercover: "飞机", cat: "交通" },
  { civilian: "西瓜", undercover: "哈密瓜", cat: "食物" },
  { civilian: "钢笔", undercover: "铅笔", cat: "文具" },
  { civilian: "眼镜", undercover: "墨镜", cat: "物品" },
  { civilian: "沙发", undercover: "椅子", cat: "家具" },
  { civilian: "面包", undercover: "蛋糕", cat: "食物" },
  { civilian: "电影", undercover: "电视剧", cat: "娱乐" },
  { civilian: "游泳", undercover: "潜水", cat: "运动" },
  { civilian: "吉他", undercover: "钢琴", cat: "乐器" },
  { civilian: "报纸", undercover: "杂志", cat: "读物" },
  { civilian: "超市", undercover: "便利店", cat: "场所" },
  { civilian: "警察", undercover: "保安", cat: "人物" },
  { civilian: "厨师", undercover: "服务员", cat: "人物" },
  { civilian: "自行车", undercover: "电动车", cat: "交通" },
  { civilian: "太阳", undercover: "月亮", cat: "自然" },
  { civilian: "大海", undercover: "湖泊", cat: "自然" },
  { civilian: "跑步", undercover: "散步", cat: "运动" },
  { civilian: "火锅", undercover: "麻辣烫", cat: "食物" },
  { civilian: "口红", undercover: "唇膏", cat: "物品" },
  { civilian: "雨伞", undercover: "阳伞", cat: "物品" },
  { civilian: "微信", undercover: "QQ", cat: "应用" },
];

export function pickWordPair(): SpyWords {
  const p = FALLBACK_PAIRS[Math.floor(Math.random() * FALLBACK_PAIRS.length)];
  return { civilian: p.civilian, undercover: p.undercover };
}

export function normalizeGuess(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, "");
}
