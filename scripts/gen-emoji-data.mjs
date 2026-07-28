// 扫描 public/emojis/*.png，把 unified 码列表写入 lib/emoji-unified.json，
// 供 lib/emoji.tsx 构建「emoji 字符 -> 图片文件名」映射（文件名即权威数据源）。
// 用法：node scripts/gen-emoji-data.mjs（仅 public/emojis 内容变化后需要重跑）
import { readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(root, "public", "emojis");

const unified = readdirSync(dir)
  .filter((f) => f.endsWith(".png"))
  .map((f) => f.slice(0, -4))
  .sort();

const out = join(root, "lib", "emoji-unified.json");
writeFileSync(out, JSON.stringify(unified));
console.log(`已写入 ${unified.length} 个 unified 码到 lib/emoji-unified.json`);
