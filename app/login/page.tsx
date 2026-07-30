"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { MessageSquare } from "lucide-react";
import Button from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    const res = await signIn("credentials", { email, password, redirect: false });
    setLoading(false);
    if (res?.error) {
      setError("邮箱或密码错误");
    } else {
      router.push("/");
      router.refresh();
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-zinc-100 px-4 dark:bg-zinc-950">
      <form onSubmit={onSubmit} className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-8 shadow-xl dark:bg-zinc-900">
        <div className="flex flex-col items-center gap-2 pb-1">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-from to-brand-to shadow-lg">
            <MessageSquare className="h-7 w-7 text-white" />
          </div>
          <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">PrivChat</h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">欢迎回来</p>
        </div>
        {error && <p className="text-sm text-red-500 text-center">{error}</p>}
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
          autoComplete="current-password"
          placeholder="密码"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <Button type="submit" size="lg" disabled={loading}>
          {loading ? "登录中…" : "登录"}
        </Button>
        <p className="text-center text-sm text-zinc-500 dark:text-zinc-400">
          没有账号？<Link href="/register" className="text-blue-600 dark:text-blue-400">注册</Link>
        </p>
      </form>
    </div>
  );
}
