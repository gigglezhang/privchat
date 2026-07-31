"use client";

import { useState } from "react";
import { Crown, Loader2, Play, Users } from "lucide-react";
import type { ClientState } from "@/games/draw-guess/protocol";
import type { Socket } from "socket.io-client";
import type { RefObject } from "react";
import Avatar from "@/components/Avatar";
import { profileUrl } from "@/lib/main-url";
import { useTheme } from "@/lib/useTheme";

export default function Lobby({
  state,
  me,
  socket,
}: {
  state: ClientState;
  me: { userId: string; name: string };
  socket: RefObject<Socket | null>;
}) {
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isStarter = state.starterId === me.userId;
  const onlineCount = state.players.filter((p) => p.online).length;
  const office = useTheme() === "office";

  function start() {
    const s = socket.current;
    if (!s || starting) return;
    setStarting(true);
    setError(null);
    s.emit("game:start", {}, (ack: { error?: string }) => {
      setStarting(false);
      if (ack?.error) setError(ack.error);
    });
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 p-8">
      <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-xl animate-fade-in-up">
        <div className="mb-5 text-center">
          <h1 className="text-2xl font-bold">{office ? "白板会议" : "你画我猜"}</h1>
          <p className="mt-1 text-sm text-t3">
            {isStarter ? "人到齐后开始游戏" : "等待房主开始游戏…"}
          </p>
        </div>

        <div className="mb-5 flex items-center gap-2 text-sm text-t3">
          <Users className="h-4 w-4" />
          <span>
            {onlineCount} 位玩家（每人画 1 轮，共 {Math.max(onlineCount, 1)} 轮）
          </span>
        </div>

        <ul className="mb-6 flex flex-col gap-2">
          {state.players.map((p) => (
            <li
              key={p.userId}
              className="flex items-center gap-3 rounded-xl bg-surface-2/60 px-3 py-2"
            >
              <div className="relative shrink-0">
                <Avatar name={p.name} avatarUrl={p.avatarUrl} size="sm" href={profileUrl(p.userId)} />
                <span
                  className={`absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border-2 border-surface ${p.online ? "bg-success" : "bg-line-strong"}`}
                />
              </div>
              <span className="min-w-0 flex-1 truncate text-sm" title={p.name}>
                {p.name}
                {p.userId === me.userId && <span className="text-t4">（你）</span>}
              </span>
              {p.userId === state.starterId && (
                <Crown className="h-4 w-4 shrink-0 text-gold" />
              )}
            </li>
          ))}
        </ul>

        <div className="mb-6 rounded-xl border border-line bg-surface-2/40 p-3 text-xs leading-relaxed text-t3">
          <p className="mb-1 font-medium text-t2">计分规则</p>
          <p>· 猜中得分 = 10 + 剩余秒数（越快猜中分越高，最高 100 分）</p>
          <p>· 每轮首个猜中的额外 +5 分；每有一人猜中，画者 +10 分</p>
          <p>· 画太久会逐步揭示「类别」和「特征」提示</p>
          <p>· 每人画 1 轮，总分最高者获胜；中途加入为观战</p>
        </div>

        {isStarter ? (
          <button
            onClick={start}
            disabled={starting || onlineCount < 2}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-brand-from to-brand-to py-3 font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            {starting ? <Loader2 className="h-5 w-5 animate-spin" /> : <Play className="h-5 w-5" />}
            {onlineCount < 2 ? "等待其他玩家加入…" : "开始游戏"}
          </button>
        ) : (
          <div className="rounded-xl bg-surface-2/60 py-3 text-center text-sm text-t3">
            房主开始后即可游玩
          </div>
        )}
        {error && <p className="mt-3 text-center text-sm text-danger">{error}</p>}
      </div>
    </main>
  );
}
