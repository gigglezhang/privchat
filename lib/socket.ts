"use client";

import { useEffect, useRef } from "react";
import { io, type Socket } from "socket.io-client";
import { wirePresence } from "@/lib/presence";

let socket: Socket | null = null;

export function getSocket(): Socket {
  if (!socket) {
    socket = io({ path: "/api/socket", transports: ["websocket"] });
    wirePresence(socket);
  }
  return socket;
}

type Handler = (...args: unknown[]) => void;

export function useSocketEvent<T extends unknown[]>(event: string, handler: (...args: T) => void) {
  const ref = useRef<Handler>(handler as Handler);
  useEffect(() => {
    ref.current = handler as Handler;
  }, [handler]);
  useEffect(() => {
    const s = getSocket();
    const fn: Handler = (...args) => ref.current(...args);
    s.on(event, fn);
    return () => {
      s.off(event, fn);
    };
  }, [event]);
}
