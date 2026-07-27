"use client";

import { io, type Socket } from "socket.io-client";

export function createSocket(): Socket {
  return io({ path: "/games/socket.io", transports: ["websocket"] });
}
