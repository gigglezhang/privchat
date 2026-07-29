"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { Check, SendHorizontal, SmilePlus } from "lucide-react";
import { Theme, type EmojiClickData } from "emoji-picker-react";
import type { ClientState } from "@/games/draw-guess/protocol";
import type { Socket } from "socket.io-client";
import type { RefObject } from "react";
import type { ChatItem } from "@/games/draw-guess/components/DrawGuessClient";
import { cn } from "@/lib/cn";
import { renderEmojis, emojiUrl } from "@/lib/emoji";
import Avatar from "@/components/Avatar";
import { profileUrl } from "@/lib/main-url";

const EmojiPicker = dynamic(() => import("emoji-picker-react"), { ssr: false });

const QUICK_EMOJIS = ["👍", "😂", "🤔", "😮", "👏"];

export default function GuessPanel({
  state,
  me,
  socket,
  chat,
}: {
  state: ClientState;
  me: { userId: string; name: string };
  socket: RefObject<Socket | null>;
  chat: ChatItem[];
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  const round = state.round;
  const isDrawer = round?.drawerId === me.userId;
  const alreadyGuessed = !!round?.guessed.includes(me.userId);
  const canGuess = state.status === "playing" && round?.phase === "drawing" && !isDrawer && !alreadyGuessed;

  const sorted = [...state.players].sort((a, b) => b.score - a.score);

  function submit() {
    const s = socket.current;
    const value = text.trim();
    if (!s || !value) return;
    s.emit("game:guess", { text: value }, (ack: { error?: string }) => {
      if (ack?.error) setError(ack.error);
      else setError(null);
    });
    setText("");
  }

  return (
    <aside className="flex w-full shrink-0 flex-col border-t border-zinc-800 bg-zinc-950 md:h-full md:w-80 md:border-l md:border-t-0">
      <p className="shrink-0 border-b border-zinc-800 px-3 py-1.5 text-center text-[11px] text-zinc-500">
        计分：猜中 = 10 + 剩余秒数 · 首个猜中 +5 · 画者每人猜中 +10
      </p>
      <div className="flex max-h-40 min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3 md:max-h-none">
        <div className="flex flex-col gap-1">
          {sorted.map((p, i) => {
            const guessedThis = !!round?.guessed.includes(p.userId);
            return (
              <div
                key={p.userId}
                className={cn(
                  "flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm",
                  round?.drawerId === p.userId && "bg-zinc-800/70"
                )}
              >
                <span className="w-4 text-center text-xs text-zinc-500">{i + 1}</span>
                <div className="relative shrink-0">
                  <Avatar name={p.name} avatarUrl={p.avatarUrl} size="xs" href={profileUrl(p.userId)} />
                  <span
                    className={cn(
                      "absolute -bottom-0.5 -right-0.5 h-1.5 w-1.5 rounded-full border border-zinc-900",
                      p.online ? "bg-emerald-500" : "bg-zinc-600"
                    )}
                  />
                </div>
                <span className="min-w-0 flex-1 truncate" title={p.name}>
                  {p.name}
                  {p.userId === me.userId && <span className="text-zinc-500">（你）</span>}
                  {round?.drawerId === p.userId && state.status === "playing" && (
                    <span className="ml-1 text-xs text-fuchsia-400">✏️</span>
                  )}
                </span>
                {guessedThis && <Check className="h-3.5 w-3.5 text-emerald-500" />}
                <span className="text-xs font-medium text-zinc-300">{p.score}</span>
              </div>
            );
          })}
        </div>

        <div className="flex flex-col gap-1 border-t border-zinc-800 pt-2">
          {chat.length === 0 && (
            <p className="py-2 text-center text-xs text-zinc-600">猜词记录会显示在这里</p>
          )}
          {chat.map((item, i) =>
            item.type === "summary" ? (
              <div
                key={i}
                className="my-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-center animate-fade-in-up"
              >
                <p className="text-xs text-zinc-400">
                  第 {item.s.n} 轮 · 答案「{item.s.word ?? "跳过"}」
                </p>
                {item.s.gains.length === 0 ? (
                  <p className="mt-0.5 text-xs text-zinc-500">无人猜中</p>
                ) : (
                  <p className="mt-0.5 text-xs text-emerald-400/90">
                    {item.s.gains.map((g) => `${g.name} +${g.gained}`).join(" · ")}
                    {item.s.drawerGain > 0 && (
                      <span className="text-fuchsia-300/90">
                        {" "}
                        · 画者 {item.s.drawerName} +{item.s.drawerGain}
                      </span>
                    )}
                  </p>
                )}
              </div>
            ) : (
              <p
                key={i}
                className={cn(
                  "text-sm",
                  item.g.correct ? "font-medium text-emerald-400" : "text-zinc-300"
                )}
              >
                <span className="text-zinc-500">{item.g.name}：</span>
                {renderEmojis(item.g.text)}
                {item.g.correct && item.g.gained != null && (
                  <span className="ml-1 text-xs text-emerald-500">+{item.g.gained}</span>
                )}
              </p>
            )
          )}
        </div>
      </div>

      <div className="relative shrink-0 border-t border-zinc-800 p-3">
        <div className="mb-2 flex items-center justify-center gap-1">
          {QUICK_EMOJIS.map((e) => (
            <button
              key={e}
              onClick={() => socket.current?.emit("game:react", { emoji: e })}
              className="rounded-lg px-1.5 py-1 text-lg transition-transform hover:scale-125 hover:bg-zinc-800"
              title="发个表情"
            >
              {renderEmojis(e)}
            </button>
          ))}
          <button
            onClick={() => setPickerOpen((v) => !v)}
            className={cn(
              "rounded-lg p-1.5 transition-colors",
              pickerOpen ? "bg-zinc-800 text-white" : "text-zinc-400 hover:bg-zinc-800 hover:text-white"
            )}
            title="更多表情"
          >
            <SmilePlus className="h-5 w-5" />
          </button>
        </div>
        {pickerOpen && (
          <>
            <div className="fixed inset-0 z-20" onClick={() => setPickerOpen(false)} />
            <div className="absolute bottom-full right-2 z-30 mb-1 animate-zoom-in">
              <EmojiPicker
                theme={Theme.DARK}
                lazyLoadEmojis
                width={320}
                height={380}
                getEmojiUrl={(unified) => emojiUrl(unified)}
                searchPlaceHolder="搜索表情"
                previewConfig={{ showPreview: false }}
                onEmojiClick={(d: EmojiClickData) => {
                  socket.current?.emit("game:react", { emoji: d.emoji });
                  setPickerOpen(false);
                }}
              />
            </div>
          </>
        )}
        {isDrawer ? (
          <p className="py-2 text-center text-sm text-zinc-500">你在画画，等大家来猜</p>
        ) : alreadyGuessed && round?.phase === "drawing" ? (
          <p className="py-2 text-center text-sm text-emerald-400">已猜中，等其他玩家…</p>
        ) : (
          <div className="flex items-center gap-2">
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) submit();
              }}
              disabled={!canGuess}
              placeholder={round?.phase === "drawing" ? "输入你的猜测…" : "等待画者动笔…"}
              maxLength={50}
              className="min-w-0 flex-1 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm outline-none transition-colors placeholder:text-zinc-600 focus:border-fuchsia-500 disabled:opacity-50"
            />
            <button
              onClick={submit}
              disabled={!canGuess || !text.trim()}
              className="rounded-xl bg-gradient-to-r from-brand-from to-brand-to p-2 text-white transition-opacity hover:opacity-90 disabled:opacity-40"
              title="发送"
            >
              <SendHorizontal className="h-4 w-4" />
            </button>
          </div>
        )}
        {error && <p className="mt-1.5 text-xs text-red-400">{error}</p>}
      </div>
    </aside>
  );
}
