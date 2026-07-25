"use client";

import { useCallback, useEffect, useState } from "react";
import type { FriendRequestDTO } from "@/lib/types";
import { getSocket } from "@/lib/socket";
import Avatar from "@/components/Avatar";
import { toast } from "@/components/Toast";
import Button from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";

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
        toast.error(ack.error);
        return;
      }
      setReceived((prev) => prev.filter((r) => r.id !== requestId));
      onChanged();
    });
  }

  return (
    <Dialog open onClose={onClose} title="好友请求">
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
            <Button size="sm" onClick={() => respond(r.id, "accept")}>
              接受
            </Button>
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
    </Dialog>
  );
}
