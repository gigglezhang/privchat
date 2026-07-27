"use client";

import { useEffect, useState } from "react";
import type { ClientState, Stroke } from "@/lib/protocol";
import type { Socket } from "socket.io-client";
import type { RefObject } from "react";
import type { ChatItem } from "@/components/DrawGuessClient";
import DrawCanvas from "@/components/DrawCanvas";
import GuessPanel from "@/components/GuessPanel";

type RoundPrivate = { n: number; choices?: string[]; word?: string };

function useCountdown(target: number | null | undefined): number {
  const [remain, setRemain] = useState(0);
  useEffect(() => {
    if (!target) {
      setRemain(0);
      return;
    }
    const update = () => setRemain(Math.max(0, Math.ceil((target - Date.now()) / 1000)));
    update();
    const t = setInterval(update, 250);
    return () => clearInterval(t);
  }, [target]);
  return remain;
}

export default function GameView({
  state,
  me,
  socket,
  strokes,
  onLocalStroke,
  chat,
  roundPrivate,
}: {
  state: ClientState;
  me: { userId: string; name: string };
  socket: RefObject<Socket | null>;
  strokes: Stroke[];
  onLocalStroke: (stroke: Stroke) => void;
  chat: ChatItem[];
  roundPrivate: RoundPrivate | null;
}) {
  const round = state.round;
  const isDrawer = round?.drawerId === me.userId;
  const phase = round?.phase;

  const drawRemain = useCountdown(phase === "drawing" ? round?.endsAt : null);
  const pickRemain = useCountdown(phase === "picking" ? round?.pickEndsAt : null);
  const nextRemain = useCountdown(phase === "roundEnd" ? round?.nextRoundAt : null);

  const drawer = state.players.find((p) => p.userId === round?.drawerId);

  function sendStroke(stroke: Stroke) {
    onLocalStroke(stroke);
    socket.current?.emit("game:stroke", { stroke });
  }

  function pickWord(word: string) {
    socket.current?.emit("game:pick-word", { word }, () => {});
  }

  const canDraw = !!isDrawer && phase === "drawing";

  return (
    <main className="flex h-screen flex-col overflow-hidden">
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-zinc-800 bg-zinc-950 px-4 py-2.5">
        <div className="flex items-center gap-3 text-sm">
          <span className="font-semibold">你画我猜</span>
          {round && (
            <span className="text-zinc-400">
              第 {round.n}/{round.total} 轮
            </span>
          )}
        </div>
        <div className="flex items-center gap-3 text-sm">
          {phase === "picking" && (
            <span className="text-zinc-400">
              {isDrawer ? `选词中… ${pickRemain}s` : `${drawer?.name ?? "画者"} 正在选词…`}
            </span>
          )}
          {phase === "drawing" && (
            <>
              <span className={drawRemain <= 10 ? "font-medium text-red-400" : "text-zinc-300"}>
                {drawRemain}s
              </span>
              {isDrawer ? (
                <span className="rounded-lg bg-fuchsia-500/15 px-2 py-0.5 text-fuchsia-300">
                  你要画：{roundPrivate?.word ?? "…"}
                </span>
              ) : (
                <span className="text-zinc-400">
                  {drawer?.name} 在画 · {round?.wordLen} 个字
                </span>
              )}
            </>
          )}
          {phase === "roundEnd" && <span className="text-zinc-400">回合结束</span>}
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <section className="relative min-h-0 flex-1 p-3">
          <DrawCanvas strokes={strokes} canDraw={canDraw} onStroke={sendStroke} />

          {phase === "picking" && isDrawer && roundPrivate?.choices && (
            <div className="absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-zinc-950/80 backdrop-blur-sm">
              <div className="flex w-full max-w-md flex-col items-center gap-4 p-6 animate-zoom-in">
                <p className="text-lg font-medium">选一个词来画</p>
                <div className="flex w-full flex-col gap-2">
                  {roundPrivate.choices.map((w) => (
                    <button
                      key={w}
                      onClick={() => pickWord(w)}
                      className="rounded-xl border border-zinc-700 bg-zinc-900 py-3 text-lg font-medium transition-colors hover:border-fuchsia-500 hover:bg-zinc-800"
                    >
                      {w}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-zinc-500">{pickRemain} 秒后自动随机选择</p>
              </div>
            </div>
          )}

          {phase === "picking" && !isDrawer && (
            <div className="absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-zinc-950/60">
              <p className="text-zinc-300 animate-fade-in-up">
                {drawer?.name ?? "画者"} 正在选词…
              </p>
            </div>
          )}

          {phase === "roundEnd" && (
            <div className="absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-zinc-950/80 backdrop-blur-sm">
              <div className="flex flex-col items-center gap-2 animate-zoom-in">
                <p className="text-sm text-zinc-400">答案是</p>
                <p className="text-3xl font-bold text-fuchsia-300">
                  {round?.revealWord ?? "（跳过）"}
                </p>
                <p className="mt-2 text-xs text-zinc-500">
                  {nextRemain > 0 ? `${nextRemain} 秒后进入下一轮` : "即将进入下一轮"}
                </p>
              </div>
            </div>
          )}
        </section>

        <GuessPanel state={state} me={me} socket={socket} chat={chat} />
      </div>
    </main>
  );
}
