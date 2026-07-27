"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, MessageSquare, UserPlus, Loader2, Check, Clock, Pencil, X } from "lucide-react";
import Avatar from "@/components/Avatar";
import { getSocket, useSocketEvent } from "@/lib/socket";
import { invalidateProfileCache } from "@/components/UserHoverCard";
import type { UserProfileWithRelation } from "@/lib/types";
import { displayName } from "@/lib/types";
import { toast } from "@/components/Toast";
import Button from "@/components/ui/Button";
import { formatLastSeen } from "@/lib/format";
import { cn } from "@/lib/utils";

const GENDER_LABEL: Record<string, string> = { male: "男", female: "女", secret: "保密" };

export default function PublicProfileClient({
  userId,
  embedded,
  onOpenChat,
  onClose,
}: {
  userId: string;
  embedded?: boolean;
  onOpenChat?: (userId: string) => void;
  onClose?: () => void;
}) {
  const router = useRouter();
  const [user, setUser] = useState<UserProfileWithRelation | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [busy, setBusy] = useState(false);
  const [online, setOnline] = useState<Set<string>>(new Set());
  const [editingRemark, setEditingRemark] = useState(false);
  const [remarkDraft, setRemarkDraft] = useState("");
  const [savingRemark, setSavingRemark] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`/api/users/${userId}`);
    if (res.status === 404) {
      setNotFound(true);
      return;
    }
    if (res.ok) {
      const data = (await res.json()) as { user: UserProfileWithRelation };
      setUser(data.user);
    }
  }, [userId]);

  useEffect(() => {
    getSocket();
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  useSocketEvent("presence:list", (ids: string[]) => setOnline(new Set(ids)));
  useSocketEvent("presence:update", ({ userId: uid, online: on }: { userId: string; online: boolean }) => {
    setOnline((prev) => {
      const next = new Set(prev);
      if (on) next.add(uid);
      else next.delete(uid);
      return next;
    });
  });
  useSocketEvent("friend:accepted", () => void load());

  async function saveRemark() {
    if (!user) return;
    const remark = remarkDraft.trim();
    setSavingRemark(true);
    const res = await fetch(`/api/friends/${userId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ remark: remark || null }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    setSavingRemark(false);
    if (!res.ok) {
      toast.error(data.error ?? "保存备注失败");
      return;
    }
    setUser((prev) => (prev ? { ...prev, remark: remark || null } : prev));
    setEditingRemark(false);
    invalidateProfileCache(userId);
    toast.success("备注已保存");
  }

  async function openChat() {
    if (onOpenChat) {
      onOpenChat(userId);
      return;
    }
    setBusy(true);
    const res = await fetch("/api/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "dm", userId }),
    });
    const data = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
    setBusy(false);
    if (!res.ok || !data.id) {
      toast.error(data.error ?? "创建会话失败");
      return;
    }
    router.push(`/?c=${data.id}`);
  }

  function addFriend() {
    setBusy(true);
    getSocket().emit("friend:request", { toUserId: userId }, (ack: { error?: string; autoAccepted?: boolean }) => {
      setBusy(false);
      if (ack?.error) {
        toast.error(ack.error);
        return;
      }
      void load();
    });
  }

  function acceptRequest(requestId: string) {
    setBusy(true);
    getSocket().emit("friend:respond", { requestId, action: "accept" }, (ack: { error?: string }) => {
      setBusy(false);
      if (ack?.error) {
        toast.error(ack.error);
        return;
      }
      void load();
    });
  }

  if (notFound) {
    return (
      <div className={cn(
        "flex flex-col items-center justify-center gap-4 bg-zinc-100 dark:bg-zinc-950",
        embedded ? "h-full" : "min-h-dvh"
      )}>
        <p className="text-zinc-500 dark:text-zinc-400">用户不存在</p>
        <Link href="/" className="text-sm text-blue-600 hover:underline dark:text-blue-400">
          返回首页
        </Link>
      </div>
    );
  }

  if (!user) {
    return (
      <div className={cn(
        "flex items-center justify-center bg-zinc-100 dark:bg-zinc-950",
        embedded ? "h-full" : "min-h-dvh"
      )}>
        <Loader2 className="h-6 w-6 animate-spin text-zinc-400" />
      </div>
    );
  }

  const isOnline = online.has(user.id);

  return (
    <div className={cn("bg-zinc-100 dark:bg-zinc-950", embedded ? "h-full overflow-y-auto" : "min-h-dvh")}>
      <div className="mx-auto max-w-xl px-4 py-6">
        <header className="mb-4 flex items-center gap-3">
          {embedded ? (
            <>
              <h1 className="flex-1 text-lg font-semibold text-zinc-900 dark:text-zinc-100">用户资料</h1>
              {onClose && (
                <button
                  onClick={onClose}
                  title="关闭"
                  className="rounded-lg p-2 text-zinc-500 transition-colors hover:bg-zinc-200 hover:text-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                >
                  <X className="h-5 w-5" />
                </button>
              )}
            </>
          ) : (
            <>
              <button
                onClick={() => router.back()}
                className="rounded-lg p-2 text-zinc-500 transition-colors hover:bg-zinc-200 hover:text-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
              <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">用户资料</h1>
            </>
          )}
        </header>

        <section className="mb-4 flex flex-col items-center gap-3 rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="relative">
            <Avatar name={user.name} avatarUrl={user.avatarUrl} size="lg" className="h-24 w-24 text-3xl" />
            {isOnline && (
              <span className="absolute bottom-1 right-1 h-4 w-4 rounded-full border-2 border-white bg-green-500 dark:border-zinc-900" />
            )}
          </div>
          <div className="text-center">
            <div className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">{displayName(user)}</div>
            {user.remark && <div className="text-xs text-zinc-400 dark:text-zinc-500">原名：{user.name}</div>}
            {user.username && <div className="text-sm text-zinc-500 dark:text-zinc-400">@{user.username}</div>}
          </div>
          <div className="text-sm text-zinc-500 dark:text-zinc-400">
            {isOnline ? <span className="text-green-600 dark:text-green-400">在线</span> : formatLastSeen(user.lastSeenAt, true)}
          </div>
          {user.bio && (
            <p className="max-w-sm text-center text-sm whitespace-pre-wrap text-zinc-600 dark:text-zinc-300">{user.bio}</p>
          )}

          <div className="mt-2 flex gap-2">
            {user.isSelf ? (
              <Link
                href="/profile"
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-gradient-to-br from-brand-from to-brand-to px-4 py-2 text-sm font-medium text-white shadow-sm transition-all hover:from-brand-from-hover hover:to-brand-to-hover active:scale-[0.98]"
              >
                编辑资料
              </Link>
            ) : (
              <>
                {(user.relation === "friend" || user.relation === "none") && (
                  <Button onClick={() => void openChat()} disabled={busy}>
                    <MessageSquare />
                    发消息
                  </Button>
                )}
                {user.relation === "none" && (
                  <Button variant="secondary" onClick={addFriend} disabled={busy}>
                    <UserPlus />
                    加好友
                  </Button>
                )}
                {user.relation === "pending_sent" && (
                  <span className="flex items-center gap-1.5 rounded-lg border border-zinc-300 px-4 py-2 text-sm text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
                    <Clock className="h-4 w-4" />
                    等待对方通过
                  </span>
                )}
                {user.relation === "pending_received" && user.requestId && (
                  <Button onClick={() => acceptRequest(user.requestId!)} disabled={busy}>
                    <Check />
                    通过好友请求
                  </Button>
                )}
              </>
            )}
          </div>
        </section>

        <section className="rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="mb-4 text-sm font-medium text-zinc-900 dark:text-zinc-100">详细信息</h2>
          <dl className="flex flex-col gap-3 text-sm">
            {!user.isSelf && user.relation === "friend" && (
              <div className="flex items-center justify-between gap-3">
                <dt className="shrink-0 text-zinc-500 dark:text-zinc-400">备注</dt>
                {editingRemark ? (
                  <div className="flex flex-1 items-center justify-end gap-1.5">
                    <input
                      autoFocus
                      value={remarkDraft}
                      maxLength={30}
                      placeholder={user.name}
                      onChange={(e) => setRemarkDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void saveRemark();
                        if (e.key === "Escape") setEditingRemark(false);
                      }}
                      className="w-40 rounded border border-blue-500 bg-white px-2 py-1 text-right text-zinc-900 outline-none dark:bg-zinc-800 dark:text-zinc-100"
                    />
                    <button
                      onClick={() => void saveRemark()}
                      disabled={savingRemark}
                      title="保存"
                      className="rounded p-1 text-blue-600 hover:bg-blue-50 disabled:opacity-40 dark:hover:bg-blue-950"
                    >
                      <Check className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => setEditingRemark(false)}
                      title="取消"
                      className="rounded p-1 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <dd className="flex items-center gap-1.5 text-zinc-900 dark:text-zinc-100">
                    {user.remark || <span className="text-zinc-400 dark:text-zinc-500">未设置</span>}
                    <button
                      onClick={() => {
                        setRemarkDraft(user.remark ?? "");
                        setEditingRemark(true);
                      }}
                      title="设置备注"
                      className="rounded p-1 text-zinc-400 hover:text-blue-600 dark:text-zinc-500 dark:hover:text-blue-400"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  </dd>
                )}
              </div>
            )}
            <div className="flex justify-between">
              <dt className="text-zinc-500 dark:text-zinc-400">邮箱</dt>
              <dd className="text-zinc-900 dark:text-zinc-100">{user.email}</dd>
            </div>
            {user.gender && (
              <div className="flex justify-between">
                <dt className="text-zinc-500 dark:text-zinc-400">性别</dt>
                <dd className="text-zinc-900 dark:text-zinc-100">{GENDER_LABEL[user.gender] ?? user.gender}</dd>
              </div>
            )}
            {user.birthday && (
              <div className="flex justify-between">
                <dt className="text-zinc-500 dark:text-zinc-400">生日</dt>
                <dd className="text-zinc-900 dark:text-zinc-100">
                  {new Date(user.birthday).toLocaleDateString("zh-CN")}
                </dd>
              </div>
            )}
            {user.region && (
              <div className="flex justify-between">
                <dt className="text-zinc-500 dark:text-zinc-400">地区</dt>
                <dd className="text-zinc-900 dark:text-zinc-100">{user.region}</dd>
              </div>
            )}
            <div className="flex justify-between">
              <dt className="text-zinc-500 dark:text-zinc-400">注册时间</dt>
              <dd className="text-zinc-900 dark:text-zinc-100">{new Date(user.createdAt).toLocaleDateString("zh-CN")}</dd>
            </div>
          </dl>
        </section>
      </div>
    </div>
  );
}
