// 从 npm registry 下载 emoji-datasource-apple 的 tarball，
// 只解出 64px Apple 表情图到 public/emojis/，供 emoji-picker-react 通过
// getEmojiUrl 走本地服务器加载（默认是 jsdelivr CDN，内网不可用）。
// 用法：node scripts/sync-emojis.mjs [本地tarball路径]
// 图片已提交进 git，仅升级表情版本时才需要重跑本脚本。
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const VERSION = "15.1.2";
const PKG = `emoji-datasource-apple-${VERSION}.tgz`;
const REGISTRIES = [
  `https://registry.npmmirror.com/emoji-datasource-apple/-/${PKG}`,
  `https://registry.npmjs.org/emoji-datasource-apple/-/${PKG}`,
];

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dest = join(root, "public", "emojis");
const tmp = mkdtempSync(join(tmpdir(), "emoji-sync-"));

try {
  let tarball = process.argv[2] ? resolve(process.argv[2]) : null;
  if (!tarball) {
    tarball = join(tmp, PKG);
    let ok = false;
    for (const url of REGISTRIES) {
      console.log(`下载 ${url}`);
      try {
        execFileSync("curl", ["-fL", "-C", "-", "--retry", "5", "--retry-delay", "3", "-o", tarball, url], { stdio: "inherit" });
        ok = true;
        break;
      } catch {
        console.warn("下载失败，换源重试…");
      }
    }
    if (!ok) throw new Error("所有 registry 均下载失败");
  }

  const extractDir = join(tmp, "x");
  mkdirSync(extractDir, { recursive: true });
  execFileSync("tar", ["-xzf", tarball, "-C", extractDir, "package/img/apple/64"], { stdio: "inherit" });

  mkdirSync(dest, { recursive: true });
  cpSync(join(extractDir, "package", "img", "apple", "64"), dest, { recursive: true });

  const count = readdirSync(dest).filter((f) => f.endsWith(".png")).length;
  console.log(`已同步 ${count} 张表情图到 public/emojis/（版本 ${VERSION}）`);
} finally {
  if (existsSync(tmp)) rmSync(tmp, { recursive: true, force: true });
}
