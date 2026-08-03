import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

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

const { genWordPairAI } = await import("../src/games/spy/ai-bot");
const { clearRecentWords, loadRecentWords } = await import("../src/games/spy/store");

const N = 5;

async function main() {
  await clearRecentWords();
  console.log(`连续生成 ${N} 组词对（已清空最近词对记录）：\n`);
  const pairs: string[] = [];
  for (let i = 0; i < N; i++) {
    const pair = await genWordPairAI();
    if (!pair) {
      console.log(`#${i + 1}: <生成失败>`);
      continue;
    }
    const s = `${pair.civilian}/${pair.undercover}`;
    pairs.push(s);
    console.log(`#${i + 1}: ${s}`);
  }

  const recent = await loadRecentWords();
  console.log(`\n最近词对记录（redis）共 ${recent.length} 条: ${recent.join("、")}`);

  const unique = new Set(pairs);
  const coffeeMilkTeaCount = pairs.filter((p) => p === "咖啡/奶茶").length;
  console.log(`\n去重后唯一词对: ${unique.size}/${pairs.length}`);
  console.log(`出现 咖啡/奶茶 次数: ${coffeeMilkTeaCount}`);

  if (pairs.length === 0) {
    console.log("❌ 全部生成失败");
    process.exit(1);
  }
  if (unique.size === 1 && pairs.length > 1) {
    console.log("❌ 所有词对完全相同，多样性修复无效");
    process.exit(1);
  }
  if (coffeeMilkTeaCount === pairs.length && pairs.length > 1) {
    console.log("❌ 仍然每次都是 咖啡/奶茶");
    process.exit(1);
  }
  console.log("\n✅ 词对生成多样性正常，不再固定为 咖啡/奶茶");
  process.exit(0);
}

main().catch((err) => {
  console.error("❌ FAIL:", err instanceof Error ? err.message : err);
  process.exit(1);
});
