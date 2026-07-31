"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import type { Socket } from "socket.io-client";
import { createSocket } from "@/lib/socket";
import { sound } from "@/lib/sound";
import type { Card, HandTypeName } from "@/games/doudizhu/cards";
import type { ClientState } from "@/games/doudizhu/protocol";
import OfficeChrome from "@/components/OfficeChrome";
import DdzLobby from "./DdzLobby";
import DdzTable from "./DdzTable";
import DdzFinished from "./DdzFinished";

export type ActionEvent =
  | { kind: "bid"; seat: number; action: "call" | "grab" | "pass" }
  | { kind: "landlord"; seat: number; bottom: Card[] }
  | { kind: "redeal" }
  | { kind: "play"; seat: number; cards: Card[]; type: HandTypeName }
  | { kind: "pass"; seat: number };

export type ReactionItem = { id: number; emoji: string; name: string; x: number };

let reactionSeq = 0;

export default function DoudizhuClient({ ticket }: { ticket: string }) {
  const [error, setError] = useState<string | null>(null);
  const [me, setMe] = useState<{ userId: string; name: string } | null>(null);
  const [state, setState] = useState<ClientState | null>(null);
  const [hand, setHand] = useState<Card[]>([]);
  const [lastAction, setLastAction] = useState<ActionEvent | null>(null);
  const [reactions, setReactions] = useState<ReactionItem[]>([]);
  const socketRef = useRef<Socket | null>(null);
  const stateRef = useRef<ClientState | null>(null);
  stateRef.current = state;
  const meRef = useRef<{ userId: string; name: string } | null>(null);
  meRef.current = me;
  const gameIdRef = useRef<string | null>(null);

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
          socket?.emit(
            "ddz:join",
            {},
            (ack: { error?: string; state?: ClientState; hand?: Card[] | null }) => {
              if (disposed) return;
              if (ack?.error) {
                setError(ack.error);
                return;
              }
              if (ack?.state) {
                setState(ack.state);
                gameIdRef.current = ack.state.gameId;
              }
              if (ack?.hand) setHand(ack.hand);
            }
          );
        });

        socket.on("ddz:state", (s: ClientState) => {
          const prev = stateRef.current;
          if (prev?.status !== "finished" && s.status === "finished") sound.fanfare();
          const uid = meRef.current?.userId;
          if (uid) {
            const seat = s.seats.findIndex((p) => p?.userId === uid);
            const myTurnNow = seat !== -1 && s.status === "playing" && s.turnSeat === seat;
            const myBidNow = seat !== -1 && s.status === "bidding" && s.bidSeat === seat;
            const wasMyTurn = seat !== -1 && prev?.status === "playing" && prev.turnSeat === seat;
            const wasMyBid = seat !== -1 && prev?.status === "bidding" && prev.bidSeat === seat;
            if ((myTurnNow && !wasMyTurn) || (myBidNow && !wasMyBid)) sound.ding();
          }
          setState(s);
        });
        socket.on("ddz:hand", ({ gameId, cards }: { gameId?: string; cards: Card[] }) => {
          // 手牌按用户房间广播, 多开标签页时会串局; 只接受本局的手牌(join ack 自带手牌, 赛前消息可安全忽略)
          if (gameIdRef.current && gameId === gameIdRef.current) setHand(cards);
        });
        socket.on("ddz:action", (a: ActionEvent) => {
          setLastAction({ ...a });
          if (a.kind === "play") {
            if (a.type === "bomb" || a.type === "rocket") sound.reveal();
            else sound.pop();
          } else if (a.kind === "landlord") {
            sound.ding();
          }
        });
        socket.on("ddz:settled", () => sound.fanfare());
        socket.on("ddz:react", (r: { uid: string; name: string; emoji: string }) => {
          sound.pop();
          const id = ++reactionSeq;
          const item: ReactionItem = { id, emoji: r.emoji, name: r.name, x: 15 + Math.random() * 70 };
          setReactions((prev) => [...prev.slice(-19), item]);
          setTimeout(() => setReactions((prev) => prev.filter((it) => it.id !== id)), 2100);
        });
        socket.on("connect_error", () => setError("连接失败，请刷新重试"));

        pingTimer = setInterval(() => {
          const s = stateRef.current;
          if (s?.status === "bidding" || s?.status === "playing") socket?.emit("ddz:ping");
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
        {state.status === "lobby" && <DdzLobby state={state} me={me} socket={socketRef} />}
        {(state.status === "bidding" || state.status === "playing") && (
          <DdzTable state={state} me={me} socket={socketRef} hand={hand} lastAction={lastAction} reactions={reactions} />
        )}
        {state.status === "finished" && <DdzFinished state={state} me={me} />}
      </>
    );
  }

  const balance =
    me && state
      ? (state.seats.find((s) => s?.userId === me.userId)?.balance ??
        state.spectators.find((s) => s.userId === me.userId)?.balance)
      : null;

  return (
    <OfficeChrome variant="sheet" status={balance != null ? `求和: ${balance.toLocaleString()}` : undefined}>
      {content}
    </OfficeChrome>
  );
}
