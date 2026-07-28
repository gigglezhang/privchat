import DrawGuessClient from "@/games/draw-guess/components/DrawGuessClient";

export default async function DrawGuessPage({
  searchParams,
}: {
  searchParams: Promise<{ ticket?: string }>;
}) {
  const { ticket } = await searchParams;
  if (!ticket) {
    return (
      <main className="flex min-h-screen items-center justify-center p-8">
        <p className="text-sm text-zinc-400">缺少游戏票据，请从聊天中的游戏卡片进入。</p>
      </main>
    );
  }
  return <DrawGuessClient ticket={ticket} />;
}
