"use client";

import { useRef } from "react";

export function useLongPress(onLongPress: (e: React.TouchEvent) => void, delay = 500) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fired = useRef(false);

  function cancel() {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }

  return {
    onTouchStart: (e: React.TouchEvent) => {
      cancel();
      fired.current = false;
      timer.current = setTimeout(() => {
        fired.current = true;
        onLongPress(e);
      }, delay);
    },
    onTouchMove: cancel,
    onTouchEnd: cancel,
    onTouchCancel: cancel,
    onClickCapture: (e: React.MouseEvent) => {
      if (fired.current) {
        fired.current = false;
        e.preventDefault();
        e.stopPropagation();
      }
    },
  };
}
