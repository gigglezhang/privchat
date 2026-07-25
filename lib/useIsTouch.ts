"use client";

import { useSyncExternalStore } from "react";

const query = "(pointer: coarse)";

function subscribe(cb: () => void) {
  const mql = window.matchMedia(query);
  mql.addEventListener("change", cb);
  return () => mql.removeEventListener("change", cb);
}

export function useIsTouch() {
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false);
}
