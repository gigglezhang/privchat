"use client";

import { useEffect, useState } from "react";
import { Lightbulb, Volume2, VolumeX } from "lucide-react";
import type { ClientState, Stroke } from "@/games/draw-guess/protocol";
import type { Socket } from "socket.io-client";
import type { RefObject } from "react";
import type { ChatItem } from "@/games/draw-guess/components/DrawGuessClient";
import { sound } from "@/lib/sound";
import DrawCanvas from "@/games/draw-guess/components/DrawCanvas";
import GuessPanel from "@/games/draw-guess/components/GuessPanel";
import ReplayCanvas from "@/games/draw-guess/components/ReplayCanvas";
import { renderEmojis } from "@/lib/emoji";

type RoundPrivate = { n: number; choices?: string[]; word?: string };

export type ReactionItem = { id: number; emoji: string; name: string; x: number };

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
  reactions,
  lastRoundStrokes,
}: {
  state: ClientState;
  me: { userId: string; name: string };
  socket: RefObject<Socket | null>;
  strokes: Stroke[];
  onLocalStroke: (stroke: Stroke) => void;
  chat: ChatItem[];
  roundPrivate: RoundPrivate | null;
  reactions: ReactionItem[];
  lastRoundStrokes: Stroke[];
}) {
  const round = state.round;
  const isDrawer = round?.drawerId === me.userId;
  const phase = round?.phase;

  const drawRemain = useCountdown(phase === "drawing" ? round?.endsAt : null);
  const pickRemain = useCountdown(phase === "picking" ? round?.pickEndsAt : null);
  const nextRemain = useCountdown(phase === "roundEnd" ? round?.nextRoundAt : null);

  const [muted, setMuted] = useState(false);
  useEffect(() => setMuted(sound.isMuted()), []);

  useEffect(() => {
    if (phase === "drawing" && drawRemain > 0 && drawRemain <= 10) sound.tick();
  }, [phase, drawRemain]);

  const drawer = state.players.find((p) => p.userId === round?.drawerId);

  function sendStroke(stroke: Stroke) {
    onLocalStroke(stroke);
    socket.current?.emit("game:stroke", { stroke });
  }

  function pickWord(word: string) {
    socket.current?.emit("game:pick-word", { word }, () => {});
  }

  function toggleMute() {
    const v = !muted;
    setMuted(v);
    sound.setMuted(v);
  }

  const canDraw = !!isDrawer && phase === "drawing";
  const hints = phase === "drawing" ? (round?.hints ?? []) : [];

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
          <button
            onClick={toggleMute}
            className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-white"
            title={muted ? "开启音效" : "静音"}
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {hints.length > 0 && (
        <div className="flex shrink-0 flex-wrap items-center justify-center gap-2 border-b border-zinc-800 bg-zinc-950/80 px-3 py-1.5">
          {hints.map((h) => (
            <span
              key={h}
              className="flex items-center gap-1 rounded-full bg-amber-500/10 px-2.5 py-0.5 text-xs text-amber-300 animate-fade-in-up"
            >
              <Lightbulb className="h-3 w-3" />
              {h}
            </span>
          ))}
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <section className="relative min-h-0 flex-1 p-3">
          <DrawCanvas strokes={strokes} canDraw={canDraw} onStroke={sendStroke} />

          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            {reactions.map((r) => (
              <div
                key={r.id}
                className="absolute bottom-24 flex flex-col items-center animate-float-up"
                style={{ left: `${r.x}%` }}
              >
                <span className="text-3xl drop-shadow">{renderEmojis(r.emoji)}</span>
                <span className="mt-0.5 rounded-full bg-zinc-950/70 px-1.5 text-[10px] text-zinc-300">
                  {r.name}
                </span>
              </div>
            ))}
          </div>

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
              <div className="flex h-full w-full max-w-lg flex-col items-center gap-2 p-4 animate-zoom-in">
                <p className="shrink-0 text-sm text-zinc-400">
                  答案是 <span className="text-xl font-bold text-fuchsia-300">{round?.revealWord ?? "（跳过）"}</span>
                </p>
                {lastRoundStrokes.length > 0 && (
                  <div className="min-h-0 w-full flex-1">
                    <ReplayCanvas strokes={lastRoundStrokes} />
                  </div>
                )}
                <p className="shrink-0 text-xs text-zinc-500">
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
