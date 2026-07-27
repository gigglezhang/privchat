import { Gamepad2 } from "lucide-react";

export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-8 text-center">
      <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-from to-brand-to text-white">
        <Gamepad2 className="h-9 w-9" />
      </span>
      <h1 className="text-xl font-semibold">小游戏</h1>
      <p className="max-w-sm text-sm text-zinc-400">
        在聊天会话中点击输入框旁的游戏按钮发起「你画我猜」，然后从消息卡片加入游戏。
      </p>
    </main>
  );
}
