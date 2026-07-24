import type { Server } from "socket.io";

const globalForIo = globalThis as unknown as { io?: Server };

export function setIo(io: Server) {
  globalForIo.io = io;
}

export function getIo() {
  return globalForIo.io;
}
