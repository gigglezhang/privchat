"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { ArrowLeft, Camera, Loader2, Check } from "lucide-react";
import Avatar from "@/components/Avatar";
import { invalidateProfileCache } from "@/components/UserHoverCard";
import type { Gender, UserProfile } from "@/lib/types";
import { cn } from "@/lib/utils";

const GENDERS: { value: Gender; label: string }[] = [
  { value: "male", label: "男" },
  { value: "female", label: "女" },
  { value: "secret", label: "保密" },
];

const inputClass =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none transition-colors focus:border-blue-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100";

export default function ProfileClient({ initial }: { initial: UserProfile }) {
  const { update } = useSession();
  const fileRef = useRef<HTMLInputElement>(null);

  const [avatarUrl, setAvatarUrl] = useState(initial.avatarUrl);
  const [uploading, setUploading] = useState(false);

  const [name, setName] = useState(initial.name);
  const [username, setUsername] = useState(initial.username ?? "");
  const [bio, setBio] = useState(initial.bio ?? "");
  const [gender, setGender] = useState<Gender | null>(initial.gender);
  const [birthday, setBirthday] = useState(initial.birthday ?? "");
  const [region, setRegion] = useState(initial.region ?? "");
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdMsg, setPwdMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function onPickAvatar(file: File) {
    if (!file.type.startsWith("image/")) {
      alert("请选择图片文件");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      alert("头像图片不能超过 5MB");
      return;
    }
    setUploading(true);
    try {
      const presign = await fetch("/api/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileName: file.name, mimeType: file.type, size: file.size }),
      });
      if (!presign.ok) throw new Error("获取上传地址失败");
      const { uploadUrl, url } = await presign.json();
      const put = await fetch(uploadUrl, { method: "PUT", body: file, headers: { "Content-Type": file.type } });
      if (!put.ok) throw new Error("上传失败");
      const res = await fetch("/api/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ avatarUrl: url }),
      });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "保存头像失败");
      setAvatarUrl(url);
      invalidateProfileCache(initial.id);
      await update();
    } catch (err) {
      alert(err instanceof Error ? err.message : "头像上传失败");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function onSaveProfile() {
    setSaving(true);
    setSaveMsg(null);
    const res = await fetch("/api/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: name.trim(),
        ...(username.trim() ? { username: username.trim() } : {}),
        bio: bio.trim() || null,
        gender,
        birthday: birthday || null,
        region: region.trim() || null,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    setSaving(false);
    if (!res.ok) {
      setSaveMsg({ ok: false, text: data.error ?? "保存失败" });
      return;
    }
    setSaveMsg({ ok: true, text: "已保存" });
    invalidateProfileCache(initial.id);
    await update();
  }

  async function onChangePassword() {
    setPwdMsg(null);
    if (newPassword !== confirmPassword) {
      setPwdMsg({ ok: false, text: "两次输入的新密码不一致" });
      return;
    }
    setPwdSaving(true);
    const res = await fetch("/api/me/password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ oldPassword, newPassword }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    setPwdSaving(false);
    if (!res.ok) {
      setPwdMsg({ ok: false, text: data.error ?? "修改失败" });
      return;
    }
    setPwdMsg({ ok: true, text: "密码已修改" });
    setOldPassword("");
    setNewPassword("");
    setConfirmPassword("");
  }

  return (
    <div className="min-h-screen bg-zinc-100 dark:bg-zinc-950">
      <div className="mx-auto max-w-xl px-4 py-6">
        <header className="mb-4 flex items-center gap-3">
          <Link
            href="/"
            className="rounded-lg p-2 text-zinc-500 transition-colors hover:bg-zinc-200 hover:text-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">个人资料</h1>
        </header>

        <section className="mb-4 flex flex-col items-center gap-3 rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="relative">
            <Avatar name={name || initial.name} avatarUrl={avatarUrl} size="lg" className="h-24 w-24 text-3xl" />
            <button
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              title="更换头像"
              className="absolute -bottom-1 -right-1 rounded-full border border-zinc-200 bg-white p-2 text-zinc-500 shadow-sm transition-colors hover:text-blue-600 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400"
            >
              {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void onPickAvatar(f);
              }}
            />
          </div>
          <div className="text-center text-sm text-zinc-500 dark:text-zinc-400">
            <div>{initial.email}</div>
            <div>注册于 {new Date(initial.createdAt).toLocaleDateString("zh-CN")}</div>
          </div>
        </section>

        <section className="mb-4 rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="mb-4 text-sm font-medium text-zinc-900 dark:text-zinc-100">基本资料</h2>
          <div className="flex flex-col gap-4">
            <label className="block">
              <span className="mb-1 block text-xs text-zinc-500 dark:text-zinc-400">昵称</span>
              <input className={inputClass} value={name} maxLength={50} onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-zinc-500 dark:text-zinc-400">用户名（3-20 位字母、数字、下划线）</span>
              <input
                className={inputClass}
                value={username}
                maxLength={20}
                placeholder="未设置"
                onChange={(e) => setUsername(e.target.value)}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-zinc-500 dark:text-zinc-400">个性签名</span>
              <textarea
                className={cn(inputClass, "resize-none")}
                rows={3}
                maxLength={200}
                value={bio}
                placeholder="介绍一下自己吧"
                onChange={(e) => setBio(e.target.value)}
              />
              <span className="mt-1 block text-right text-xs text-zinc-400">{bio.length}/200</span>
            </label>
            <div>
              <span className="mb-1 block text-xs text-zinc-500 dark:text-zinc-400">性别</span>
              <div className="flex gap-2">
                {GENDERS.map((g) => (
                  <button
                    key={g.value}
                    type="button"
                    onClick={() => setGender(g.value)}
                    className={cn(
                      "rounded-lg border px-3 py-1.5 text-sm transition-colors",
                      gender === g.value
                        ? "border-blue-600 bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-400"
                        : "border-zinc-300 text-zinc-600 hover:border-zinc-400 dark:border-zinc-700 dark:text-zinc-400"
                    )}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            </div>
            <label className="block">
              <span className="mb-1 block text-xs text-zinc-500 dark:text-zinc-400">生日</span>
              <input
                type="date"
                className={inputClass}
                value={birthday}
                max={new Date().toISOString().slice(0, 10)}
                onChange={(e) => setBirthday(e.target.value)}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-zinc-500 dark:text-zinc-400">地区</span>
              <input
                className={inputClass}
                value={region}
                maxLength={50}
                placeholder="如：上海"
                onChange={(e) => setRegion(e.target.value)}
              />
            </label>
            <div className="flex items-center gap-3">
              <button
                onClick={() => void onSaveProfile()}
                disabled={saving || !name.trim()}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
              >
                {saving ? "保存中…" : "保存"}
              </button>
              {saveMsg && (
                <span className={cn("flex items-center gap-1 text-sm", saveMsg.ok ? "text-green-600" : "text-red-500")}>
                  {saveMsg.ok && <Check className="h-4 w-4" />}
                  {saveMsg.text}
                </span>
              )}
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="mb-4 text-sm font-medium text-zinc-900 dark:text-zinc-100">账号安全</h2>
          <div className="flex flex-col gap-4">
            <label className="block">
              <span className="mb-1 block text-xs text-zinc-500 dark:text-zinc-400">当前密码</span>
              <input
                type="password"
                className={inputClass}
                value={oldPassword}
                autoComplete="current-password"
                onChange={(e) => setOldPassword(e.target.value)}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-zinc-500 dark:text-zinc-400">新密码（至少 6 位）</span>
              <input
                type="password"
                className={inputClass}
                value={newPassword}
                autoComplete="new-password"
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-zinc-500 dark:text-zinc-400">确认新密码</span>
              <input
                type="password"
                className={inputClass}
                value={confirmPassword}
                autoComplete="new-password"
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </label>
            <div className="flex items-center gap-3">
              <button
                onClick={() => void onChangePassword()}
                disabled={pwdSaving || !oldPassword || !newPassword || !confirmPassword}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
              >
                {pwdSaving ? "修改中…" : "修改密码"}
              </button>
              {pwdMsg && (
                <span className={cn("flex items-center gap-1 text-sm", pwdMsg.ok ? "text-green-600" : "text-red-500")}>
                  {pwdMsg.ok && <Check className="h-4 w-4" />}
                  {pwdMsg.text}
                </span>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
