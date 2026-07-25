export function formatLastSeen(iso?: string | null, withPrefix = false) {
  if (!iso) return "离线";
  const d = new Date(iso);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  const text = sameDay
    ? d.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" });
  return withPrefix ? `最后在线 ${text}` : text;
}
