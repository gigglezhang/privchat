"use client";

import { useState } from "react";
import type { ConversationDTO } from "@/lib/types";
import { cn } from "@/lib/utils";
import Avatar from "@/components/Avatar";
import Button from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";

export default function ForwardDialog({
  conversations,
  currentId,
  count,
  onClose,
  onConfirm,
}: {
  conversations: ConversationDTO[];
  currentId: string;
  count: number;
  onClose: () => void;
  onConfirm: (targetConversationId: string) => void;
}) {
  const [filter, setFilter] = useState("");
  const [targetId, setTargetId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const list = conversations.filter((c) => {
    const name = c.type === "group" ? (c.name ?? "群聊") : (c.peer?.remark || c.peer?.name || "");
    return !filter.trim() || name.toLowerCase().includes(filter.trim().toLowerCase());
  });

  async function confirm() {
    if (!targetId || sending) return;
    setSending(true);
    onConfirm(targetId);
  }

  return (
    <Dialog open onClose={onClose} title={`转发 ${count} 条消息到`}>
      <Input
        autoFocus
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        placeholder="搜索会话…"
      />

      <div className="mt-3 max-h-64 overflow-y-auto">
        {list.map((c) => {
          const name = c.type === "group" ? (c.name ?? "群聊") : (c.peer?.remark || c.peer?.name || "会话");
          const avatarUrl = c.type === "group" ? c.avatarUrl : (c.peer?.avatarUrl ?? null);
          const active = targetId === c.id;
          return (
            <button
              key={c.id}
              onClick={() => setTargetId(c.id)}
              className={cn(
                "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800",
                active && "bg-blue-50 dark:bg-blue-950/40"
              )}
            >
              <Avatar name={name} avatarUrl={avatarUrl} size="sm" />
              <div className="flex-1 min-w-0">
                <div className="truncate font-medium text-zinc-900 dark:text-zinc-100">{name}</div>
                <div className="text-sm text-zinc-400 dark:text-zinc-500">
                  {c.type === "group" ? `群聊 · ${c.members.length} 人` : "单聊"}
                  {c.id === currentId && " · 当前会话"}
                </div>
              </div>
              {active && <span className="text-blue-600 dark:text-blue-400">✓</span>}
            </button>
          );
        })}
        {list.length === 0 && (
          <p className="py-4 text-center text-sm text-zinc-400 dark:text-zinc-500">没有匹配的会话</p>
        )}
      </div>

      <div className="mt-4 flex justify-end gap-2">
        <button
          onClick={onClose}
          className="rounded-lg px-4 py-2 text-zinc-500 transition-colors hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
        >
          取消
        </button>
        <Button onClick={confirm} disabled={!targetId || sending}>
          {sending ? "转发中…" : "转发"}
        </Button>
      </div>
    </Dialog>
  );
}
