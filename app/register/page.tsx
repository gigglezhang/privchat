"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { MessageSquare } from "lucide-react";
import Button from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    const res = await fetch("/api/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, email, password }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "注册失败");
      setLoading(false);
      return;
    }
    await signIn("credentials", { email, password, redirect: false });
    router.push("/");
    router.refresh();
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-zinc-100 px-4 dark:bg-zinc-950">
      <form onSubmit={onSubmit} className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-8 shadow-xl dark:bg-zinc-900">
        <div className="flex flex-col items-center gap-2 pb-1">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-from to-brand-to shadow-lg">
            <MessageSquare className="h-7 w-7 text-white" />
          </div>
          <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">SnapChat</h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">创建你的账号</p>
        </div>
        {error && <p className="text-sm text-red-500 text-center">{error}</p>}
        <Input
          required
          autoComplete="nickname"
          placeholder="昵称"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Input
          type="email"
          required
          autoComplete="email"
          placeholder="邮箱"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Input
          type="password"
          required
          minLength={6}
          autoComplete="new-password"
          placeholder="密码（至少 6 位）"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <Button type="submit" size="lg" disabled={loading}>
          {loading ? "注册中…" : "注册"}
        </Button>
        <p className="text-center text-sm text-zinc-500 dark:text-zinc-400">
          已有账号？<Link href="/login" className="text-blue-600 dark:text-blue-400">登录</Link>
        </p>
      </form>
    </div>
  );
}
