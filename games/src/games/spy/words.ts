export function normalizeGuess(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, "");
}
