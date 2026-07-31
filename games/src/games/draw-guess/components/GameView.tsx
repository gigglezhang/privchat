"use client";

import { useEffect, useState } from "react";
import { Lightbulb, Volume2, VolumeX } from "lucide-react";
import type { ClientState, Stroke } from "@/games/draw-guess/protocol";
import type { Socket } from "socket.io-client";
import type { RefObject } from "react";
import type { ChatItem } from "@/games/draw-guess/components/DrawGuessClient";
import { sound } from "@/lib/sound";
import { useTheme } from "@/lib/useTheme";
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
  const office = useTheme() === "office";

  return (
    <main className="flex h-screen flex-col overflow-hidden">
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-line bg-app px-4 py-2.5">
        <div className="flex items-center gap-3 text-sm">
          <span className="font-semibold">{office ? "在线白板" : "你画我猜"}</span>
          {round && (
            <span className="text-t3">
              第 {round.n}/{round.total} 轮
            </span>
          )}
        </div>
        <div className="flex items-center gap-3 text-sm">
          {phase === "picking" && (
            <span className="text-t3">
              {isDrawer ? `选词中… ${pickRemain}s` : `${drawer?.name ?? "画者"} 正在选词…`}
            </span>
          )}
          {phase === "drawing" && (
            <>
              <span className={drawRemain <= 10 ? "font-medium text-danger" : "text-t2"}>
                {drawRemain}s
              </span>
              {isDrawer ? (
                <span className="rounded-lg bg-brand-soft px-2 py-0.5 text-brand-text">
                  {office ? "当前条目" : "你要画"}：{roundPrivate?.word ?? "…"}
                </span>
              ) : (
                <span className="text-t3">
                  {drawer?.name} 在画 · {round?.wordLen} 个字
                </span>
              )}
            </>
          )}
          {phase === "roundEnd" && <span className="text-t3">回合结束</span>}
          <button
            onClick={toggleMute}
            className="rounded-lg p-1.5 text-t3 transition-colors hover:bg-surface-2 hover:text-t1"
            title={muted ? "开启音效" : "静音"}
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {hints.length > 0 && !office && (
        <div className="flex shrink-0 flex-wrap items-center justify-center gap-2 border-b border-line bg-app/80 px-3 py-1.5">
          {hints.map((h) => (
            <span
              key={h}
              className="flex items-center gap-1 rounded-full bg-gold/10 px-2.5 py-0.5 text-xs text-gold animate-fade-in-up"
            >
              <Lightbulb className="h-3 w-3" />
              {h}
            </span>
          ))}
        </div>
      )}

      {hints.length > 0 && office && (
        <div className="flex shrink-0 items-center gap-2 border-b border-line bg-surface px-3 py-1.5">
          <span className="border-r border-line pr-2 font-serif text-xs italic text-t4">fx</span>
          <span className="truncate text-xs text-t2">{hints.join("，")}</span>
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
                <span className="mt-0.5 rounded-full bg-app/70 px-1.5 text-[10px] text-t2">
                  {r.name}
                </span>
              </div>
            ))}
          </div>

          {phase === "picking" && isDrawer && roundPrivate?.choices && (
            <div className="absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-app/80 backdrop-blur-sm">
              <div className="flex w-full max-w-md flex-col items-center gap-4 p-6 animate-zoom-in">
                <p className="text-lg font-medium">选一个词来画</p>
                <div className="flex w-full flex-col gap-2">
                  {roundPrivate.choices.map((w) => (
                    <button
                      key={w}
                      onClick={() => pickWord(w)}
                      className="rounded-xl border border-line-strong bg-surface py-3 text-lg font-medium transition-colors hover:border-brand hover:bg-surface-2"
                    >
                      {w}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-t4">{pickRemain} 秒后自动随机选择</p>
              </div>
            </div>
          )}

          {phase === "picking" && !isDrawer && (
            <div className="absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-app/60">
              <p className="text-t2 animate-fade-in-up">
                {drawer?.name ?? "画者"} 正在选词…
              </p>
            </div>
          )}

          {phase === "roundEnd" && (
            <div className="absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-app/80 backdrop-blur-sm">
              <div className="flex h-full w-full max-w-lg flex-col items-center gap-2 p-4 animate-zoom-in">
                <p className="shrink-0 text-sm text-t3">
                  答案是 <span className="text-xl font-bold text-brand-text">{round?.revealWord ?? "（跳过）"}</span>
                </p>
                {lastRoundStrokes.length > 0 && (
                  <div className="min-h-0 w-full flex-1">
                    <ReplayCanvas strokes={lastRoundStrokes} />
                  </div>
                )}
                <p className="shrink-0 text-xs text-t4">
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
