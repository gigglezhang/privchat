"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MessageSquare, UserRound, Pencil } from "lucide-react";
import Avatar from "@/components/Avatar";
import type { UserProfileWithRelation } from "@/lib/types";
import { displayName } from "@/lib/types";

const TTL = 60_000;
const cache = new Map<string, { data: UserProfileWithRelation; ts: number }>();

export function invalidateProfileCache(userId?: string) {
  if (userId) cache.delete(userId);
  else cache.clear();
}

async function fetchProfile(userId: string): Promise<UserProfileWithRelation | null> {
  const hit = cache.get(userId);
  if (hit && Date.now() - hit.ts < TTL) return hit.data;
  const res = await fetch(`/api/users/${userId}`);
  if (!res.ok) return null;
  const { user } = (await res.json()) as { user: UserProfileWithRelation };
  cache.set(userId, { data: user, ts: Date.now() });
  return user;
}

function formatLastSeen(iso?: string | null) {
  if (!iso) return "离线";
  const d = new Date(iso);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  return sameDay
    ? `最后在线 ${d.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}`
    : `最后在线 ${d.toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" })}`;
}

const CARD_W = 288;
const CARD_H = 230;

export default function HoverProfileCard({
  userId,
  online,
  isSelf,
  fallback,
  children,
}: {
  userId: string;
  online?: boolean;
  isSelf?: boolean;
  fallback: { name: string; avatarUrl?: string | null };
  children: React.ReactNode;
}) {
  const router = useRouter();
  const triggerRef = useRef<HTMLSpanElement>(null);
  const enterTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [profile, setProfile] = useState<UserProfileWithRelation | null>(cache.get(userId)?.data ?? null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    return () => {
      if (enterTimer.current) clearTimeout(enterTimer.current);
      if (leaveTimer.current) clearTimeout(leaveTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  function onEnter() {
    if (leaveTimer.current) clearTimeout(leaveTimer.current);
    enterTimer.current = setTimeout(() => {
      const el = triggerRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      let left = r.right + 8;
      if (left + CARD_W > window.innerWidth - 8) left = r.left - CARD_W - 8;
      if (left < 8) left = 8;
      let top = r.top - 8;
      if (top + CARD_H > window.innerHeight - 8) top = window.innerHeight - CARD_H - 8;
      if (top < 8) top = 8;
      setPos({ top, left });
      setOpen(true);
      fetchProfile(userId)
        .then((d) => {
          if (d) setProfile(d);
        })
        .catch(() => {});
    }, 200);
  }

  function onLeave() {
    if (enterTimer.current) clearTimeout(enterTimer.current);
    leaveTimer.current = setTimeout(() => setOpen(false), 150);
  }

  async function openChat() {
    setBusy(true);
    const res = await fetch("/api/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "dm", userId }),
    });
    const data = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
    setBusy(false);
    setOpen(false);
    if (!res.ok || !data.id) {
      alert(data.error ?? "创建会话失败");
      return;
    }
    router.push(`/?c=${data.id}`);
  }

  const name = profile?.name ?? fallback.name;
  const avatarUrl = profile?.avatarUrl ?? fallback.avatarUrl ?? null;
  const self = isSelf ?? profile?.isSelf ?? false;
  const statusText = online === true ? "在线" : formatLastSeen(profile?.lastSeenAt);
  const title = profile ? displayName(profile) : name;

  return (
    <span ref={triggerRef} onMouseEnter={onEnter} onMouseLeave={onLeave} className="inline-flex shrink-0">
      {children}
      {open &&
        pos &&
        createPortal(
          <div
            onMouseEnter={onEnter}
            onMouseLeave={onLeave}
            onClick={(e) => e.stopPropagation()}
            style={{ top: pos.top, left: pos.left }}
            className="fixed z-50 w-72 rounded-xl border border-zinc-200 bg-white p-4 shadow-lg animate-zoom-in dark:border-zinc-700 dark:bg-zinc-900"
          >
            <div className="flex items-start gap-3">
              <div className="relative shrink-0">
                <Avatar name={name} avatarUrl={avatarUrl} size="lg" className="h-14 w-14 text-lg" />
                {online && (
                  <span className="absolute bottom-0.5 right-0.5 h-3.5 w-3.5 rounded-full border-2 border-white bg-green-500 dark:border-zinc-900" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="truncate font-semibold text-zinc-900 dark:text-zinc-100">{title}</span>
                  {profile?.relation === "friend" && (
                    <span className="shrink-0 rounded bg-blue-50 px-1.5 py-0.5 text-xs text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
                      好友
                    </span>
                  )}
                </div>
                {profile?.remark && (
                  <div className="truncate text-xs text-zinc-400 dark:text-zinc-500">原名：{profile.name}</div>
                )}
                {profile?.username && (
                  <div className="truncate text-sm text-zinc-500 dark:text-zinc-400">@{profile.username}</div>
                )}
                <div className={online ? "text-xs text-green-600 dark:text-green-400" : "text-xs text-zinc-400 dark:text-zinc-500"}>
                  {statusText}
                </div>
              </div>
            </div>

            {profile?.bio && (
              <p className="mt-3 line-clamp-2 text-sm text-zinc-600 dark:text-zinc-300">{profile.bio}</p>
            )}

            <div className="mt-3 flex gap-2 border-t border-zinc-100 pt-3 dark:border-zinc-800">
              {self ? (
                <Link
                  href="/profile"
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-blue-700"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  编辑资料
                </Link>
              ) : (
                <>
                  <button
                    onClick={() => void openChat()}
                    disabled={busy}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    发消息
                  </button>
                  <Link
                    href={`/users/${userId}`}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-zinc-300 px-3 py-1.5 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  >
                    <UserRound className="h-3.5 w-3.5" />
                    查看资料
                  </Link>
                </>
              )}
            </div>
          </div>,
          document.body
        )}
    </span>
  );
}
