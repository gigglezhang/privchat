"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import type { Socket } from "socket.io-client";
import { createSocket } from "@/lib/socket";
import { sound } from "@/lib/sound";
import type { ClientState } from "@/games/spy/protocol";
import OfficeChrome from "@/components/OfficeChrome";
import SpyLobby from "./SpyLobby";
import SpyRoom from "./SpyRoom";
import SpyFinished from "./SpyFinished";

export type ReactionItem = { id: number; emoji: string; name: string; x: number };

let reactionSeq = 0;

export default function SpyClient({ ticket }: { ticket: string }) {
  const [error, setError] = useState<string | null>(null);
  const [me, setMe] = useState<{ userId: string; name: string } | null>(null);
  const [state, setState] = useState<ClientState | null>(null);
  const [myWord, setMyWord] = useState<string | null | undefined>(undefined);
  const [reactions, setReactions] = useState<ReactionItem[]>([]);
  const socketRef = useRef<Socket | null>(null);
  const stateRef = useRef<ClientState | null>(null);
  stateRef.current = state;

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
          socket?.emit("spy:join", {}, (ack: { error?: string; state?: ClientState; word?: string | null }) => {
            if (disposed) return;
            if (ack?.error) {
              setError(ack.error);
              return;
            }
            if (ack?.state) {
              setState(ack.state);
              if (ack.state.status === "playing") setMyWord(ack.word ?? null);
            }
          });
        });

        socket.on("spy:state", (s: ClientState) => {
          setState(s);
        });
        socket.on("spy:word", (w: { gameId: string; word: string | null }) => {
          if (w.gameId !== stateRef.current?.gameId) return;
          setMyWord(w.word);
        });
        socket.on("spy:action", () => {
          sound.pop();
        });
        socket.on("spy:settled", () => {
          sound.fanfare();
        });
        socket.on("spy:react", (r: { uid: string; name: string; emoji: string }) => {
          sound.pop();
          const id = ++reactionSeq;
          const item: ReactionItem = { id, emoji: r.emoji, name: r.name, x: 15 + Math.random() * 70 };
          setReactions((prev) => [...prev.slice(-19), item]);
          setTimeout(() => setReactions((prev) => prev.filter((it) => it.id !== id)), 2100);
        });
        socket.on("connect_error", () => setError("连接失败，请刷新重试"));

        pingTimer = setInterval(() => {
          const s = stateRef.current;
          if (s?.status === "playing") socket?.emit("spy:ping");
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
  } else {
    content = (
      <>
        {state.status === "lobby" && <SpyLobby state={state} me={me} socket={socketRef} />}
        {state.status === "playing" && <SpyRoom state={state} me={me} socket={socketRef} myWord={myWord} reactions={reactions} />}
        {state.status === "finished" && <SpyFinished state={state} me={me} />}
      </>
    );
  }

  return <OfficeChrome variant="vote">{content}</OfficeChrome>;
}
