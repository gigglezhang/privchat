import type { GameState } from "./protocol";

const MAIN_API_URL = () => (process.env.MAIN_API_URL ?? "http://localhost:3000").replace(/\/$/, "");

type ReportPayload = {
  gameId: string;
  status: "playing" | "finished" | "cancelled";
  answer?: string;
  scores?: { userId: string; name: string; avatarUrl: string | null; score: number }[];
  rounds?: number;
  multiplier?: number;
  landlordId?: string;
  landlordName?: string;
};

export async function reportToMain(payload: ReportPayload): Promise<void> {
  const secret = process.env.GAME_INTERNAL_SECRET;
  if (!secret) {
    console.error("[main-api] GAME_INTERNAL_SECRET not set, skip report", payload.gameId, payload.status);
    return;
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(`${MAIN_API_URL()}/api/internal/game-result`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-internal-secret": secret },
        body: JSON.stringify(payload),
      });
      if (res.ok) return;
      console.error("[main-api] report failed", res.status, await res.text().catch(() => ""));
    } catch (err) {
      console.error("[main-api] report error", err);
    }
  }
}

export function buildScoresReport(state: GameState) {
  return [...state.players]
    .sort((a, b) => b.score - a.score)
    .map((p) => ({ userId: p.userId, name: p.name, avatarUrl: p.avatarUrl, score: p.score }));
}
