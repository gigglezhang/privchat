"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import Button from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { cn } from "@/lib/utils";

export default function ChangePasswordDialog({ onClose }: { onClose: () => void }) {
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function onSubmit() {
    setMsg(null);
    if (newPassword !== confirmPassword) {
      setMsg({ ok: false, text: "两次输入的新密码不一致" });
      return;
    }
    setSaving(true);
    const res = await fetch("/api/me/password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ oldPassword, newPassword }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    setSaving(false);
    if (!res.ok) {
      setMsg({ ok: false, text: data.error ?? "修改失败" });
      return;
    }
    setMsg({ ok: true, text: "密码已修改" });
    setOldPassword("");
    setNewPassword("");
    setConfirmPassword("");
  }

  return (
    <Dialog open onClose={onClose} title="修改密码" width="sm">
      <div className="flex flex-col gap-4">
        <label className="block">
          <span className="mb-1 block text-xs text-zinc-500 dark:text-zinc-400">当前密码</span>
          <Input
            type="password"
            value={oldPassword}
            autoComplete="current-password"
            onChange={(e) => setOldPassword(e.target.value)}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs text-zinc-500 dark:text-zinc-400">新密码（至少 6 位）</span>
          <Input
            type="password"
            value={newPassword}
            autoComplete="new-password"
            onChange={(e) => setNewPassword(e.target.value)}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs text-zinc-500 dark:text-zinc-400">确认新密码</span>
          <Input
            type="password"
            value={confirmPassword}
            autoComplete="new-password"
            onChange={(e) => setConfirmPassword(e.target.value)}
          />
        </label>
        <div className="flex items-center gap-3">
          <Button
            onClick={() => void onSubmit()}
            disabled={saving || !oldPassword || !newPassword || !confirmPassword}
          >
            {saving ? "修改中…" : "修改密码"}
          </Button>
          {msg && (
            <span className={cn("flex items-center gap-1 text-sm", msg.ok ? "text-green-600" : "text-red-500")}>
              {msg.ok && <Check className="h-4 w-4" />}
              {msg.text}
            </span>
          )}
        </div>
      </div>
    </Dialog>
  );
}
