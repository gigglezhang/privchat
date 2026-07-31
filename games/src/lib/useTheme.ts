"use client";

import { useSyncExternalStore } from "react";

export type GameTheme = "game" | "office";

const STORAGE_KEY = "game-theme";

function getSnapshot(): GameTheme {
  return document.documentElement.dataset.theme === "office" ? "office" : "game";
}

function getServerSnapshot(): GameTheme {
  return "game";
}

function subscribe(cb: () => void) {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => mo.disconnect();
}

export function useTheme(): GameTheme {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export function isOfficeTheme(): boolean {
  return typeof document !== "undefined" && document.documentElement.dataset.theme === "office";
}

export function toggleTheme() {
  const next: GameTheme = getSnapshot() === "office" ? "game" : "office";
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    /* 隐私模式下忽略持久化 */
  }
}
