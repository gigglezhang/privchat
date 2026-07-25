"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import type { ConversationDTO, UserLite } from "@/lib/types";
import { getSocket } from "@/lib/socket";
import { cn } from "@/lib/utils";
import Avatar from "@/components/Avatar";
import HoverProfileCard from "@/components/UserHoverCard";
import { toast } from "@/components/Toast";
import { confirmDialog } from "@/components/ConfirmDialog";
import Button from "@/components/ui/Button";
import IconButton from "@/components/ui/IconButton";
import { Input, Textarea } from "@/components/ui/Input";

type Ack = { error?: string; ok?: boolean; added?: boolean; pending?: boolean };

export default function GroupPanel({
  conversation,
  me,
  online,
  onClose,
  onChanged,
}: {
  conversation: ConversationDTO;
  me: UserLite;
  online: Set<string>;
  onClose: () => void;
  onChanged: () => void;
}) {
  const isOwner = conversation.members.find((m) => m.userId === me.id)?.role === "owner";
  const [editingName, setEditingName] = useState(false);
  const [nameValue, setNameValue] = useState(conversation.name ?? "");
  const [editingAnnouncement, setEditingAnnouncement] = useState(false);
  const [announcementValue, setAnnouncementValue] = useState(conversation.announcement ?? "");
  const [showInvite, setShowInvite] = useState(false);
  const [friends, setFriends] = useState<UserLite[]>([]);
  const [inviteSelected, setInviteSelected] = useState<UserLite[]>([]);
  const [inviting, setInviting] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!showInvite) return;
    fetch("/api/friends")
      .then((res) => (res.ok ? res.json() : { friends: [] }))
      .then((data) => setFriends(data.friends));
  }, [showInvite]);

  function emit(event: string, payload: unknown): Promise<Ack> {
    return new Promise((resolve) => getSocket().emit(event, payload, (ack: Ack) => resolve(ack ?? {})));
  }

  async function saveName() {
    const trimmed = nameValue.trim();
    if (!trimmed || trimmed === conversation.name) {
      setEditingName(false);
      setNameValue(conversation.name ?? "");
      return;
    }
    const ack = await emit("group:update", { conversationId: conversation.id, name: trimmed });
    if (ack.error) toast.error(ack.error);
    else toast.success("群名已更新");
    setEditingName(false);
    onChanged();
  }

  async function saveAnnouncement() {
    const ack = await emit("group:update", { conversationId: conversation.id, announcement: announcementValue });
    if (ack.error) toast.error(ack.error);
    else toast.success("群公告已更新");
    setEditingAnnouncement(false);
    onChanged();
  }

  async function onPickAvatar(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const presign = await fetch("/api/upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fileName: file.name, mimeType: file.type, size: file.size }),
    });
    if (!presign.ok) return toast.error("上传失败");
    const { uploadUrl, url } = await presign.json();
    const put = await fetch(uploadUrl, { method: "PUT", body: file, headers: { "Content-Type": file.type } });
    if (!put.ok) return toast.error("上传失败");
    const ack = await emit("group:update", { conversationId: conversation.id, avatarUrl: url });
    if (ack.error) toast.error(ack.error);
    onChanged();
  }

  async function removeMember(u: UserLite) {
    const ok = await confirmDialog({
      title: "移出成员",
      description: `确定把 ${u.name} 移出群聊吗？`,
      confirmText: "移出",
      danger: true,
    });
    if (!ok) return;
    const ack = await emit("group:member:remove", { conversationId: conversation.id, userId: u.id });
    if (ack.error) toast.error(ack.error);
    onChanged();
  }

  async function sendInvites() {
    if (inviteSelected.length === 0) return;
    setInviting(true);
    const errors: string[] = [];
    let pendingCount = 0;
    let addedCount = 0;
    for (const u of inviteSelected) {
      const ack = await emit("group:invite", { conversationId: conversation.id, inviteeId: u.id });
      if (ack.error) errors.push(`${u.name}：${ack.error}`);
      else if (ack.added) addedCount++;
      else pendingCount++;
    }
    setInviting(false);
    setShowInvite(false);
    setInviteSelected([]);
    if (errors.length) toast.error(errors.join("；"));
    else if (addedCount > 0 && pendingCount === 0) toast.success("已加入群聊");
    else toast.info("邀请已发送，等待群主审批");
    onChanged();
  }

  async function respondInvite(inviteId: string, action: "approve" | "decline") {
    const ack = await emit("group:invite:respond", { inviteId, action });
    if (ack.error) toast.error(ack.error);
    onChanged();
  }

  async function leave() {
    const ok = await confirmDialog({
      title: "退出群聊",
      description: "确定退出群聊吗？",
      confirmText: "退出",
      danger: true,
    });
    if (!ok) return;
    const ack = await emit("group:leave", { conversationId: conversation.id });
    if (ack.error) toast.error(ack.error);
    onClose();
    onChanged();
  }

  async function dissolve() {
    const ok = await confirmDialog({
      title: "解散群聊",
      description: "确定解散群聊吗？所有消息记录将被删除。",
      confirmText: "解散",
      danger: true,
    });
    if (!ok) return;
    const ack = await emit("group:dissolve", { conversationId: conversation.id });
    if (ack.error) toast.error(ack.error);
    onClose();
    onChanged();
  }

  const memberIds = new Set(conversation.members.map((m) => m.userId));
  const invitableFriends = friends.filter((f) => !memberIds.has(f.id));
  const pendingInvites = conversation.pendingInvites ?? [];

  return (
    <div className="fixed inset-0 z-40 flex h-full w-full flex-col border-l border-zinc-200 bg-white animate-fade-in dark:border-zinc-800 dark:bg-zinc-900 md:static md:z-auto md:w-80 md:shrink-0">
      <header className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
        <span className="font-medium text-zinc-900 dark:text-zinc-100">群信息</span>
        <IconButton icon={<X />} title="关闭" onClick={onClose} />
      </header>

      <div className="flex-1 overflow-y-auto">
        <div className="flex flex-col items-center gap-2 border-b border-zinc-200 px-4 py-4 dark:border-zinc-800">
          <input ref={avatarInputRef} type="file" accept="image/*" className="hidden" onChange={onPickAvatar} />
          <button
            onClick={() => isOwner && avatarInputRef.current?.click()}
            title={isOwner ? "更换群头像" : undefined}
            className={cn(isOwner && "cursor-pointer hover:opacity-80 transition-opacity")}
          >
            <Avatar name="群" avatarUrl={conversation.avatarUrl} size="lg" />
          </button>
          {editingName ? (
            <div className="flex w-full items-center gap-2">
              <Input
                autoFocus
                value={nameValue}
                onChange={(e) => setNameValue(e.target.value)}
                maxLength={50}
                className="flex-1 px-2 py-1"
              />
              <button onClick={saveName} className="text-sm text-blue-600 dark:text-blue-400">保存</button>
              <button onClick={() => { setEditingName(false); setNameValue(conversation.name ?? ""); }} className="text-sm text-zinc-400">取消</button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <span className="font-medium text-zinc-900 dark:text-zinc-100">{conversation.name}</span>
              {isOwner && (
                <button onClick={() => setEditingName(true)} className="text-xs text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300">改名</button>
              )}
            </div>
          )}
        </div>

        <div className="border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
          <div className="mb-1 flex items-center justify-between">
            <span className="text-sm font-medium text-zinc-500 dark:text-zinc-400">群公告</span>
            {isOwner && !editingAnnouncement && (
              <button onClick={() => { setAnnouncementValue(conversation.announcement ?? ""); setEditingAnnouncement(true); }} className="text-xs text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300">
                编辑
              </button>
            )}
          </div>
          {editingAnnouncement ? (
            <div className="flex flex-col gap-2">
              <Textarea
                autoFocus
                value={announcementValue}
                onChange={(e) => setAnnouncementValue(e.target.value)}
                rows={3}
                maxLength={500}
                placeholder="输入群公告…"
                className="px-2 py-1"
              />
              <div className="flex justify-end gap-2">
                <button onClick={() => setEditingAnnouncement(false)} className="text-sm text-zinc-400">取消</button>
                <button onClick={saveAnnouncement} className="text-sm text-blue-600 dark:text-blue-400">保存</button>
              </div>
            </div>
          ) : (
            <p className="whitespace-pre-wrap text-sm text-zinc-600 dark:text-zinc-300">{conversation.announcement || "暂无公告"}</p>
          )}
        </div>

        {isOwner && pendingInvites.length > 0 && (
          <div className="border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
            <div className="mb-2 text-sm font-medium text-zinc-500 dark:text-zinc-400">待审批邀请（{pendingInvites.length}）</div>
            {pendingInvites.map((inv) => (
              <div key={inv.id} className="flex items-center gap-2 py-1.5">
                <Avatar name={inv.invitee.name} size="xs" className="h-7 w-7" />
                <div className="flex-1 min-w-0 text-sm text-zinc-900 dark:text-zinc-100">
                  <span className="font-medium">{inv.inviter.name}</span>
                  <span className="text-zinc-400 dark:text-zinc-500"> 邀请 </span>
                  <span className="font-medium">{inv.invitee.name}</span>
                </div>
                <Button size="sm" onClick={() => respondInvite(inv.id, "approve")}>同意</Button>
                <button onClick={() => respondInvite(inv.id, "decline")} className="rounded px-2 py-0.5 text-xs text-zinc-500 transition-colors hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800">拒绝</button>
              </div>
            ))}
          </div>
        )}

        <div className="px-4 py-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-medium text-zinc-500 dark:text-zinc-400">成员（{conversation.members.length}）</span>
            <button onClick={() => setShowInvite((v) => !v)} className="text-xs text-blue-600 hover:underline dark:text-blue-400">+ 邀请好友</button>
          </div>

          {showInvite && (
            <div className="mb-3 rounded-lg border border-zinc-200 p-2 dark:border-zinc-700">
              <div className="max-h-40 overflow-y-auto">
                {invitableFriends.map((f) => {
                  const checked = inviteSelected.some((s) => s.id === f.id);
                  return (
                    <button
                      key={f.id}
                      onClick={() => setInviteSelected((prev) => (checked ? prev.filter((s) => s.id !== f.id) : [...prev, f]))}
                      className={cn(
                        "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm text-zinc-900 transition-colors hover:bg-zinc-50 dark:text-zinc-100 dark:hover:bg-zinc-800",
                        checked && "bg-blue-50 dark:bg-blue-950/40"
                      )}
                    >
                      <Avatar name={f.name} avatarUrl={f.avatarUrl} size="xs" />
                      <span className="flex-1 truncate">{f.name}</span>
                      {checked && <span className="text-blue-600 dark:text-blue-400">✓</span>}
                    </button>
                  );
                })}
                {invitableFriends.length === 0 && <p className="py-2 text-center text-xs text-zinc-400 dark:text-zinc-500">没有可邀请的好友</p>}
              </div>
              <div className="mt-2 flex justify-end gap-2">
                <button onClick={() => { setShowInvite(false); setInviteSelected([]); }} className="text-xs text-zinc-400">取消</button>
                <Button
                  size="sm"
                  onClick={sendInvites}
                  disabled={inviteSelected.length === 0 || inviting}
                >
                  {inviting ? "邀请中…" : `邀请（${inviteSelected.length}）`}
                </Button>
              </div>
            </div>
          )}

          {conversation.members.map((m) => (
            <div key={m.userId} className="flex items-center gap-2 py-1.5">
              <HoverProfileCard
                userId={m.userId}
                online={online.has(m.userId)}
                isSelf={m.userId === me.id}
                fallback={{ name: m.user.name, avatarUrl: m.user.avatarUrl }}
              >
                <Link href={`/users/${m.userId}`} title="查看资料" className="relative block shrink-0">
                  <Avatar name={m.user.name} avatarUrl={m.user.avatarUrl} size="sm" />
                  {online.has(m.userId) && (
                    <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-green-500 border-2 border-white dark:border-zinc-900" />
                  )}
                </Link>
              </HoverProfileCard>
              <Link href={`/users/${m.userId}`} className="flex-1 truncate text-sm text-zinc-900 hover:underline dark:text-zinc-100">
                {m.user.name}
                {m.userId === me.id && <span className="text-zinc-400 dark:text-zinc-500">（我）</span>}
              </Link>
              {m.role === "owner" && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-700 dark:bg-amber-950/60 dark:text-amber-400">群主</span>}
              {isOwner && m.userId !== me.id && (
                <button onClick={() => removeMember(m.user)} className="text-xs text-zinc-400 hover:text-red-500">移出</button>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="border-t border-zinc-200 p-3 dark:border-zinc-800">
        {isOwner ? (
          <button onClick={dissolve} className="w-full rounded-lg border border-red-200 py-2 text-sm text-red-500 transition-colors hover:bg-red-50 dark:border-red-900/50 dark:hover:bg-red-950/40">
            解散群聊
          </button>
        ) : (
          <button onClick={leave} className="w-full rounded-lg border border-red-200 py-2 text-sm text-red-500 transition-colors hover:bg-red-50 dark:border-red-900/50 dark:hover:bg-red-950/40">
            退出群聊
          </button>
        )}
      </div>
    </div>
  );
}
