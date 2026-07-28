import type { Card } from "./cards";

export function rankLabel(card: Card): string {
  if (card === "XJ") return "小王";
  if (card === "BJ") return "大王";
  return card.slice(1);
}

const SUIT_CHAR: Record<string, string> = { S: "♠", H: "♥", C: "♣", D: "♦" };

export function suitLabel(card: Card): string {
  return SUIT_CHAR[card[0]] ?? "";
}

export function isRed(card: Card): boolean {
  return card[0] === "H" || card[0] === "D" || card === "BJ";
}
