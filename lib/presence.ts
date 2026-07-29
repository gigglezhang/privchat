"use client";

import { useSyncExternalStore } from "react";
import type { Socket } from "socket.io-client";

let online = new Set<string>();
const listeners = new Set<() => void>();
let wiredSocket: Socket | null = null;

function notify() {
  for (const l of listeners) l();
}

export function wirePresence(s: Socket) {
  if (wiredSocket === s) return;
  wiredSocket = s;
  s.on("presence:list", (ids: string[]) => {
    online = new Set(ids);
    notify();
  });
  s.on("presence:update", ({ userId, online: on }: { userId: string; online: boolean }) => {
    const next = new Set(online);
    if (on) next.add(userId);
    else next.delete(userId);
    online = next;
    notify();
  });
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function getSnapshot(): Set<string> {
  return online;
}

export function usePresence(): Set<string> {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
