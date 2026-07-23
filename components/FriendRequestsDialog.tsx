"use client";

import { useCallback, useEffect, useState } from "react";
import { X } from "lucide-react";
import type { FriendRequestDTO } from "@/lib/types";
import { getSocket } from "@/lib/socket";
import Avatar from "@/components/Avatar";

export default function FriendRequestsDialog({
  onClose,
  onChanged,
}: {
  onClose: () => void;
  onChanged: () => void;
}) {
  const [received, setReceived] = useState<FriendRequestDTO[]>([]);
  const [sent, setSent] = useState<FriendRequestDTO[]>([]);

  const load = useCallback(async () => {
    const res = await fetch("/api/friends/requests");
    if (res.ok) {
      const data = await res.json();
      setReceived(data.received);
      setSent(data.sent);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  function respond(requestId: string, action: "accept" | "decline") {
    getSocket().emit("friend:respond", { requestId, action }, (ack: { error?: string }) => {
      if (ack?.error) {
        alert(ack.error);
        return;
      }
      setReceived((prev) => prev.filter((r) => r.id !== requestId));
      onChanged();
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm animate-fade-in" onClick={onClose}>
      <div
        className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl animate-zoom-in dark:bg-zinc-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">好友请求</h2>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800 dark:hover:text-zinc-300"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto">
          {received.length === 0 && sent.length === 0 && (
            <p className="py-4 text-center text-sm text-zinc-400 dark:text-zinc-500">暂无好友请求</p>
          )}

          {received.length > 0 && <div className="mb-1 text-xs font-medium text-zinc-400 dark:text-zinc-500">收到的请求</div>}
          {received.map((r) => (
            <div key={r.id} className="flex items-center gap-3 rounded-lg px-2 py-2">
              <Avatar name={r.user.name} size="sm" />
              <div className="flex-1 min-w-0">
                <div className="font-medium text-zinc-900 dark:text-zinc-100">{r.user.name}</div>
                <div className="truncate text-sm text-zinc-400 dark:text-zinc-500">{r.user.email}</div>
              </div>
              <button
                onClick={() => respond(r.id, "accept")}
                className="rounded-lg bg-blue-600 px-3 py-1 text-sm text-white transition-colors hover:bg-blue-700"
              >
                接受
              </button>
              <button
                onClick={() => respond(r.id, "decline")}
                className="rounded-lg px-3 py-1 text-sm text-zinc-500 transition-colors hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
              >
                拒绝
              </button>
            </div>
          ))}

          {sent.length > 0 && <div className="mb-1 mt-3 text-xs font-medium text-zinc-400 dark:text-zinc-500">我发出的</div>}
          {sent.map((r) => (
            <div key={r.id} className="flex items-center gap-3 rounded-lg px-2 py-2">
              <Avatar name={r.user.name} size="sm" />
              <div className="flex-1 min-w-0">
                <div className="font-medium text-zinc-900 dark:text-zinc-100">{r.user.name}</div>
                <div className="truncate text-sm text-zinc-400 dark:text-zinc-500">{r.user.email}</div>
              </div>
              <span className="text-sm text-zinc-400 dark:text-zinc-500">等待同意</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
