"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { createSocket } from "@/lib/socket";
import type { ClientState, GuessEvent, RoundSummaryEvent, Stroke } from "@/games/draw-guess/protocol";
import type { Socket } from "socket.io-client";
import { sound } from "@/lib/sound";
import OfficeChrome from "@/components/OfficeChrome";
import Lobby from "@/games/draw-guess/components/Lobby";
import GameView, { type ReactionItem } from "@/games/draw-guess/components/GameView";
import FinishedView from "@/games/draw-guess/components/FinishedView";

type RoundPrivate = { n: number; choices?: string[]; word?: string };

export type ChatItem =
  | { type: "guess"; g: GuessEvent }
  | { type: "summary"; s: RoundSummaryEvent };

let reactionSeq = 0;

export default function DrawGuessClient({ ticket }: { ticket: string }) {
  const [error, setError] = useState<string | null>(null);
  const [me, setMe] = useState<{ userId: string; name: string } | null>(null);
  const [state, setState] = useState<ClientState | null>(null);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [lastRoundStrokes, setLastRoundStrokes] = useState<Stroke[]>([]);
  const [chat, setChat] = useState<ChatItem[]>([]);
  const [reactions, setReactions] = useState<ReactionItem[]>([]);
  const [roundPrivate, setRoundPrivate] = useState<RoundPrivate | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const stateRef = useRef<ClientState | null>(null);
  const strokesRef = useRef<Stroke[]>([]);
  stateRef.current = state;
  strokesRef.current = strokes;

  useEffect(() => {
    let disposed = false;
    let socket: Socket | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;

    const unlock = () => sound.unlock();
    window.addEventListener("pointerdown", unlock, { once: true });

    (async () => {
      try {
        const res = await fetch("/games/api/auth/exchange", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ticket }),
        });
        const data = (await res.json().catch(() => null)) as
          | { me?: { userId: string; name: string }; error?: string }
          | null;
        if (!res.ok || !data?.me) {
          setError(data?.error ?? "票据无效或已过期");
          return;
        }
        if (disposed) return;
        setMe(data.me);

        socket = createSocket();
        socketRef.current = socket;

        socket.on("connect", () => {
          socket?.emit("game:join", {}, (ack: { error?: string; state?: ClientState; strokes?: Stroke[] }) => {
            if (disposed) return;
            if (ack?.error) {
              setError(ack.error);
              return;
            }
            if (ack?.state) setState(ack.state);
            if (ack?.strokes) setStrokes(ack.strokes);
          });
        });

        socket.on("game:state", (s: ClientState) => {
          setState((prev) => {
            if (prev?.round?.phase !== "roundEnd" && s.round?.phase === "roundEnd") sound.reveal();
            if (prev?.status !== "finished" && s.status === "finished") sound.fanfare();
            if (prev?.round?.n !== s.round?.n) {
              setStrokes([]);
              setRoundPrivate(null);
              if (s.round?.phase !== "roundEnd") setLastRoundStrokes([]);
            }
            return s;
          });
        });
        socket.on("game:stroke", ({ stroke }: { stroke: Stroke }) => {
          setStrokes((prev) => [...prev, stroke]);
        });
        socket.on("game:strokes-clear", () => {
          setLastRoundStrokes(strokesRef.current);
          setStrokes([]);
        });
        socket.on("game:guess", (g: GuessEvent) => {
          if (g.correct) sound.ding();
          setChat((prev) => [...prev.slice(-99), { type: "guess", g }]);
        });
        socket.on("game:round-summary", (s: RoundSummaryEvent) => {
          setChat((prev) => [...prev.slice(-99), { type: "summary", s }]);
        });
        socket.on("game:react", (r: { uid: string; name: string; emoji: string }) => {
          sound.pop();
          const id = ++reactionSeq;
          const item: ReactionItem = { id, emoji: r.emoji, name: r.name, x: 15 + Math.random() * 70 };
          setReactions((prev) => [...prev.slice(-19), item]);
          setTimeout(() => setReactions((prev) => prev.filter((it) => it.id !== id)), 2100);
        });
        socket.on("game:round-private", (rp: RoundPrivate) => setRoundPrivate(rp));
        socket.on("connect_error", () => setError("连接失败，请刷新重试"));

        pingTimer = setInterval(() => {
          if (stateRef.current?.status === "playing") socket?.emit("game:ping");
        }, 3000);
      } catch {
        if (!disposed) setError("网络错误");
      }
    })();

    return () => {
      disposed = true;
      window.removeEventListener("pointerdown", unlock);
      if (pingTimer) clearInterval(pingTimer);
      socket?.disconnect();
      socketRef.current = null;
    };
  }, [ticket]);

  let content: React.ReactNode;
  if (error) {
    content = (
      <main className="flex min-h-screen flex-col items-center justify-center gap-3 p-8 text-center">
        <p className="text-sm text-danger">{error}</p>
        <button onClick={() => window.close()} className="text-sm text-t3 underline">
          关闭页面
        </button>
      </main>
    );
  } else if (!me || !state) {
    content = (
      <main className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-t4" />
      </main>
    );
  } else if (state.status === "lobby") {
    content = <Lobby state={state} me={me} socket={socketRef} />;
  } else if (state.status === "finished") {
    content = <FinishedView state={state} me={me} />;
  } else {
    content = (
      <GameView
        state={state}
        me={me}
        socket={socketRef}
        strokes={strokes}
        onLocalStroke={(stroke) => setStrokes((prev) => [...prev, stroke])}
        chat={chat}
        roundPrivate={roundPrivate}
        reactions={reactions}
        lastRoundStrokes={lastRoundStrokes}
      />
    );
  }

  return <OfficeChrome variant="board">{content}</OfficeChrome>;
}
