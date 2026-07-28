const drafts = new Map<string, string>();

export function getDraft(conversationId: string): string {
  return drafts.get(conversationId) ?? "";
}

export function setDraft(conversationId: string, value: string) {
  if (value) drafts.set(conversationId, value);
  else drafts.delete(conversationId);
}

type ChatState = { activeId: string | null; tab: "chats" | "friends" };

function key(userId: string) {
  return `chat-state:${userId}`;
}

export function saveChatState(userId: string, state: ChatState) {
  try {
    sessionStorage.setItem(key(userId), JSON.stringify(state));
  } catch {}
}

export function loadChatState(userId: string): ChatState | null {
  try {
    const raw = sessionStorage.getItem(key(userId));
    if (!raw) return null;
    const data = JSON.parse(raw) as Partial<ChatState>;
    return {
      activeId: typeof data.activeId === "string" ? data.activeId : null,
      tab: data.tab === "friends" ? "friends" : "chats",
    };
  } catch {
    return null;
  }
}

export function clearChatState(userId: string) {
  try {
    sessionStorage.removeItem(key(userId));
  } catch {}
}

const INPUT_HEIGHT_KEY = "chat-input-height";

export function getInputHeight(): number | null {
  try {
    const v = localStorage.getItem(INPUT_HEIGHT_KEY);
    const n = v ? Number(v) : NaN;
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

export function setInputHeight(h: number | null) {
  try {
    if (h == null) localStorage.removeItem(INPUT_HEIGHT_KEY);
    else localStorage.setItem(INPUT_HEIGHT_KEY, String(Math.round(h)));
  } catch {}
}
