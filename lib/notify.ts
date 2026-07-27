"use client";

import type { ConversationDTO, MessageDTO } from "@/lib/types";

let audioCtx: AudioContext | null = null;

export function playNotifySound() {
  try {
    audioCtx ??= new AudioContext();
    if (audioCtx.state === "suspended") void audioCtx.resume();
    const t = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, t);
    osc.frequency.setValueAtTime(660, t + 0.12);
    gain.gain.setValueAtTime(0.12, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(t);
    osc.stop(t + 0.3);
  } catch {}
}

export async function ensureNotifyPermission(): Promise<boolean> {
  if (typeof window === "undefined" || typeof Notification === "undefined") return false;
  if (Notification.permission === "granted") return true;
  if (Notification.permission === "denied") return false;
  try {
    return (await Notification.requestPermission()) === "granted";
  } catch {
    return false;
  }
}

export function messagePreview(m: MessageDTO): string {
  if (m.recalledAt) return "撤回了一条消息";
  switch (m.type) {
    case "image":
      return "[图片]";
    case "video":
      return "[视频]";
    case "audio":
      return "[语音]";
    case "file":
      return `[文件] ${m.attachments?.[0]?.fileName ?? ""}`.trim();
    case "game":
      return "[你画我猜]";
    default:
      return m.content.slice(0, 80);
  }
}

export function convDisplayName(c: ConversationDTO): string {
  if (c.type === "group") return c.name ?? "群聊";
  return c.peer?.remark || c.peer?.name || "会话";
}

export function notifyMessage(msg: MessageDTO, conv: ConversationDTO) {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  const body = conv.type === "group" ? `${msg.sender.name}: ${messagePreview(msg)}` : messagePreview(msg);
  try {
    const n = new Notification(convDisplayName(conv), {
      body,
      icon: msg.sender.avatarUrl ?? undefined,
      tag: `conv-${conv.id}`,
    });
    n.onclick = () => {
      window.focus();
      n.close();
    };
  } catch {}
}
