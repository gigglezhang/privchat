const MAIN_API_URL = () => (process.env.MAIN_API_URL ?? "http://localhost:3000").replace(/\/$/, "");

export type BalanceInfo = { uid: string; balance: number; reliefRemaining: number };

export async function fetchBalances(uids: string[]): Promise<BalanceInfo[]> {
  const secret = process.env.GAME_INTERNAL_SECRET;
  if (!secret || uids.length === 0) return [];
  try {
    const res = await fetch(`${MAIN_API_URL()}/api/internal/beans/balance?uids=${encodeURIComponent(uids.join(","))}`, {
      headers: { "x-internal-secret": secret },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { players?: BalanceInfo[] };
    return data.players ?? [];
  } catch {
    return [];
  }
}

export async function claimRelief(uid: string): Promise<{ ok: boolean; balance?: number; reliefRemaining?: number; error?: string }> {
  const secret = process.env.GAME_INTERNAL_SECRET;
  if (!secret) return { ok: false, error: "服务未配置" };
  try {
    const res = await fetch(`${MAIN_API_URL()}/api/internal/beans/relief`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-internal-secret": secret },
      body: JSON.stringify({ uid }),
    });
    const data = (await res.json().catch(() => null)) as { balance?: number; reliefRemaining?: number; error?: string } | null;
    if (!res.ok) return { ok: false, error: data?.error ?? "领取失败", balance: data?.balance, reliefRemaining: data?.reliefRemaining };
    return { ok: true, balance: data?.balance, reliefRemaining: data?.reliefRemaining };
  } catch {
    return { ok: false, error: "网络错误" };
  }
}

export type SettleResult = { uid: string; delta: number; balanceAfter: number };

export async function settleBeans(gameId: string, deltas: { uid: string; delta: number }[]): Promise<SettleResult[] | null> {
  const secret = process.env.GAME_INTERNAL_SECRET;
  if (!secret) {
    console.error("[beans] GAME_INTERNAL_SECRET not set, skip settle", gameId);
    return null;
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(`${MAIN_API_URL()}/api/internal/beans/settle`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-internal-secret": secret },
        body: JSON.stringify({ gameId, deltas }),
      });
      const data = (await res.json().catch(() => null)) as { applied?: SettleResult[] } | null;
      if (res.ok && data?.applied) return data.applied;
      console.error("[beans] settle failed", res.status, JSON.stringify(data));
    } catch (err) {
      console.error("[beans] settle error", err);
    }
  }
  return null;
}
