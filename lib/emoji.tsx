import { useState, type ReactNode } from "react";
import unifiedList from "@/lib/emoji-unified.json";

const FE0F = "\uFE0F";

function unifiedToChar(unified: string): string {
  return unified
    .split("-")
    .map((h) => String.fromCodePoint(parseInt(h, 16)))
    .join("");
}

export function emojiUnifiedOf(char: string): string | undefined {
  return charToUnified.get(char);
}

export function emojiUrl(unified: string): string {
  return `/emojis/${unified}.png`;
}

const charToUnified = new Map<string, string>();
for (const u of unifiedList as string[]) {
  charToUnified.set(unifiedToChar(u), u);
}
for (const u of unifiedList as string[]) {
  const c = unifiedToChar(u);
  if (u.includes("fe0f")) {
    const stripped = c.replaceAll(FE0F, "");
    if (stripped && !charToUnified.has(stripped)) charToUnified.set(stripped, u);
  } else {
    const withFe0f = c + FE0F;
    if (!charToUnified.has(withFe0f)) charToUnified.set(withFe0f, u);
  }
}

const sortedChars = [...charToUnified.keys()].sort((a, b) => b.length - a.length);
const escaped = sortedChars.map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
const EMOJI_RE = new RegExp(`(${escaped.join("|")})`, "g");
const EMOJI_TEST_RE = new RegExp(EMOJI_RE.source);

export function hasEmojiChar(text: string): boolean {
  return EMOJI_TEST_RE.test(text);
}

export type EmojiPart = { kind: "text" | "emoji"; value: string; unified?: string };

export function splitEmojis(text: string): EmojiPart[] {
  const parts = text.split(EMOJI_RE);
  if (parts.length === 1) return [{ kind: "text", value: text }];
  const out: EmojiPart[] = [];
  for (const p of parts) {
    if (!p) continue;
    const u = charToUnified.get(p);
    out.push(u ? { kind: "emoji", value: p, unified: u } : { kind: "text", value: p });
  }
  return out;
}

export const EMOJI_IMG_CLASS = "emoji-img";

function EmojiImg({ unified, char }: { unified: string; char: string }) {
  const [err, setErr] = useState(false);
  if (err) return <>{char}</>;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={emojiUrl(unified)}
      alt={char}
      draggable={false}
      loading="lazy"
      className={EMOJI_IMG_CLASS}
      onError={() => setErr(true)}
    />
  );
}

export function renderEmojis(text: string): ReactNode {
  const parts = splitEmojis(text);
  if (parts.length === 1 && parts[0].kind === "text") return text;
  return parts.map((p, i) =>
    p.kind === "emoji" && p.unified ? <EmojiImg key={i} unified={p.unified} char={p.value} /> : p.value
  );
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function textToHtml(text: string): string {
  return splitEmojis(text)
    .map((p) =>
      p.kind === "emoji" && p.unified
        ? `<img src="${emojiUrl(p.unified)}" alt="${p.value}" data-emoji="${p.value}" draggable="false" class="${EMOJI_IMG_CLASS}">`
        : escapeHtml(p.value)
    )
    .join("");
}
