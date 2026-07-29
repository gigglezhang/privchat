"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Button from "@/components/ui/Button";

type Rect = { x: number; y: number; w: number; h: number };

export default function ScreenshotCropper({
  imgUrl,
  onConfirm,
  onCancel,
}: {
  imgUrl: string;
  onConfirm: (rect: { x: number; y: number; width: number; height: number }) => void;
  onCancel: () => void;
}) {
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [viewport] = useState<{ w: number; h: number } | null>(() =>
    typeof window === "undefined"
      ? null
      : { w: window.innerWidth, h: window.innerHeight }
  );
  const [rect, setRect] = useState<Rect | null>(null);
  const [dragging, setDragging] = useState(false);
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const onCancelRef = useRef(onCancel);

  useEffect(() => {
    onCancelRef.current = onCancel;
  }, [onCancel]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onCancelRef.current();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function onMouseDown(e: React.MouseEvent) {
    startRef.current = { x: e.clientX, y: e.clientY };
    setRect({ x: e.clientX, y: e.clientY, w: 0, h: 0 });
    setDragging(true);
  }

  function onMouseMove(e: React.MouseEvent) {
    const start = startRef.current;
    if (!dragging || !start) return;
    setRect({
      x: Math.min(start.x, e.clientX),
      y: Math.min(start.y, e.clientY),
      w: Math.abs(e.clientX - start.x),
      h: Math.abs(e.clientY - start.y),
    });
  }

  function onMouseUp() {
    setDragging(false);
    startRef.current = null;
    setRect((r) => (r && r.w >= 4 && r.h >= 4 ? r : null));
  }

  function confirm() {
    if (!rect || !natural || !viewport) return;
    const scaleX = natural.w / viewport.w;
    const scaleY = natural.h / viewport.h;
    onConfirm({
      x: Math.round(rect.x * scaleX),
      y: Math.round(rect.y * scaleY),
      width: Math.round(rect.w * scaleX),
      height: Math.round(rect.h * scaleY),
    });
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 cursor-crosshair select-none overflow-hidden bg-black"
      onMouseDown={onMouseDown}
      onMouseMove={onMouseMove}
      onMouseUp={onMouseUp}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={imgUrl}
        alt=""
        draggable={false}
        onLoad={(e) =>
          setNatural({
            w: e.currentTarget.naturalWidth,
            h: e.currentTarget.naturalHeight,
          })
        }
        className="absolute inset-0 h-full w-full object-fill"
      />
      <div className="absolute inset-0 bg-black/40" />
      {rect && viewport && (
        <>
          <div
            className="absolute overflow-hidden border-2 border-blue-500"
            style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imgUrl}
              alt=""
              draggable={false}
              className="absolute max-w-none"
              style={{
                left: -rect.x,
                top: -rect.y,
                width: viewport.w,
                height: viewport.h,
              }}
            />
          </div>
          <div
            className="absolute rounded bg-black/70 px-1.5 py-0.5 text-xs text-white"
            style={{ left: rect.x, top: Math.max(0, rect.y - 22) }}
          >
            {rect.w} × {rect.h}
          </div>
          {!dragging && (
            <div
              className="absolute flex gap-2 rounded-lg bg-white p-1.5 shadow-lg"
              style={{
                left: Math.max(
                  8,
                  Math.min(rect.x + rect.w - 150, viewport.w - 170)
                ),
                top:
                  rect.y + rect.h + 52 < viewport.h
                    ? rect.y + rect.h + 8
                    : rect.y + rect.h - 52,
              }}
              onMouseDown={(e) => e.stopPropagation()}
              onMouseUp={(e) => e.stopPropagation()}
            >
              <button
                onClick={onCancel}
                className="rounded-md px-3 py-1 text-sm text-zinc-600 hover:bg-zinc-100"
              >
                ✕ 取消
              </button>
              <Button onClick={confirm} className="rounded-md px-3 py-1 text-sm">
                ✓ 完成
              </Button>
            </div>
          )}
        </>
      )}
      {!rect && (
        <div className="pointer-events-none absolute left-1/2 top-8 -translate-x-1/2 rounded-full bg-black/60 px-4 py-1.5 text-sm text-white">
          拖拽选择截图区域，Esc 取消
        </div>
      )}
    </div>,
    document.body
  );
}
