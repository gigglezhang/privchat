"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Eraser, Pen, Trash2 } from "lucide-react";
import type { Stroke, StrokePoint } from "@/games/draw-guess/protocol";
import { drawStroke } from "@/games/draw-guess/canvas-draw";
import { cn } from "@/lib/cn";
import { useTheme } from "@/lib/useTheme";

const COLORS = ["#111827", "#ef4444", "#f97316", "#eab308", "#22c55e", "#3b82f6", "#8b5cf6", "#ec4899"];
const SIZES = [
  { label: "细", v: 0.006 },
  { label: "中", v: 0.014 },
  { label: "粗", v: 0.03 },
];
const ERASER_SIZE = 0.04;

export default function DrawCanvas({
  strokes,
  canDraw,
  onStroke,
}: {
  strokes: Stroke[];
  canDraw: boolean;
  onStroke: (stroke: Stroke) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const drawnCount = useRef(0);
  const drawing = useRef(false);
  const pending = useRef<StrokePoint[]>([]);
  const flushTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const [sizeTick, setSizeTick] = useState(0);

  const [color, setColor] = useState(COLORS[0]);
  const [size, setSize] = useState(SIZES[1].v);
  const [eraser, setEraser] = useState(false);
  const office = useTheme() === "office";
  const tool = useRef({ color: COLORS[0], size: SIZES[1].v });
  tool.current = { color: eraser ? "#ffffff" : color, size: eraser ? ERASER_SIZE : size };

  const redrawAll = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const w = canvas.width / dpr;
    const h = canvas.height / dpr;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    drawnCount.current = 0;
  }, []);

  const syncSize = useCallback(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const rect = wrap.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    canvas.style.width = `${rect.width}px`;
    canvas.style.height = `${rect.height}px`;
    redrawAll();
    setSizeTick((t) => t + 1);
  }, [redrawAll]);

  useEffect(() => {
    syncSize();
    const wrap = wrapRef.current;
    if (!wrap) return;
    const ro = new ResizeObserver(syncSize);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [syncSize]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.width / dpr;
    const h = canvas.height / dpr;
    if (strokes.length < drawnCount.current) {
      redrawAll();
    }
    for (let i = drawnCount.current; i < strokes.length; i++) {
      drawStroke(ctx, strokes[i], w, h);
    }
    drawnCount.current = strokes.length;
  }, [strokes, redrawAll, sizeTick]);

  const flush = useCallback(() => {
    if (pending.current.length === 0) return;
    const pts = pending.current;
    pending.current = drawing.current ? [pts[pts.length - 1]] : [];
    onStroke({ t: "pen", c: tool.current.color, s: tool.current.size, p: pts });
  }, [onStroke]);

  useEffect(() => {
    if (!canDraw) return;
    flushTimer.current = setInterval(flush, 60);
    return () => {
      if (flushTimer.current) clearInterval(flushTimer.current);
    };
  }, [canDraw, flush]);

  function pointFromEvent(e: { clientX: number; clientY: number }, rect: DOMRect): StrokePoint {
    return [
      Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
      Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)),
    ];
  }

  function onPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!canDraw) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    pending.current = [pointFromEvent(e.nativeEvent, e.currentTarget.getBoundingClientRect())];
  }

  function onPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!canDraw || !drawing.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const native = e.nativeEvent;
    const events =
      typeof native.getCoalescedEvents === "function" && native.getCoalescedEvents().length > 0
        ? native.getCoalescedEvents()
        : [native];
    for (const ev of events) pending.current.push(pointFromEvent(ev, rect));
  }

  function onPointerUp() {
    if (!drawing.current) return;
    drawing.current = false;
    flush();
    pending.current = [];
  }

  function clearAll() {
    if (!canDraw) return;
    onStroke({ t: "clear" });
  }

  return (
    <div className="relative flex h-full w-full flex-col">
      <div ref={wrapRef} className="relative min-h-0 flex-1">
        <canvas
          ref={canvasRef}
          className={cn("absolute inset-0 rounded-xl", canDraw ? "cursor-crosshair touch-none" : "", office && "border border-line")}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        />
      </div>

      {canDraw && (
        <div className="flex flex-wrap items-center justify-center gap-2 pt-3">
          <div className="flex items-center gap-1.5 rounded-xl border border-line bg-surface px-2 py-1.5">
            {COLORS.map((c) => (
              <button
                key={c}
                onClick={() => {
                  setColor(c);
                  setEraser(false);
                }}
                className={cn(
                  "h-6 w-6 rounded-full border-2 transition-transform hover:scale-110",
                  !eraser && color === c ? "border-t1 scale-110" : "border-transparent"
                )}
                style={{ backgroundColor: c }}
                title={c}
              />
            ))}
          </div>
          <div className="flex items-center gap-1 rounded-xl border border-line bg-surface px-2 py-1.5">
            {SIZES.map((s) => (
              <button
                key={s.label}
                onClick={() => {
                  setSize(s.v);
                  setEraser(false);
                }}
                className={cn(
                  "rounded-lg px-2 py-1 text-xs transition-colors",
                  !eraser && size === s.v ? "bg-surface-3 text-t1" : "text-t3 hover:text-t1"
                )}
              >
                {s.label}
              </button>
            ))}
          </div>
          <button
            onClick={() => setEraser((v) => !v)}
            className={cn(
              "flex items-center gap-1 rounded-xl border px-3 py-2 text-xs transition-colors",
              eraser
                ? "border-brand/40 bg-brand-soft text-brand-text"
                : "border-line bg-surface text-t3 hover:text-t1"
            )}
          >
            {eraser ? <Pen className="h-4 w-4" /> : <Eraser className="h-4 w-4" />}
            橡皮
          </button>
          <button
            onClick={clearAll}
            className="flex items-center gap-1 rounded-xl border border-line bg-surface px-3 py-2 text-xs text-t3 transition-colors hover:text-danger"
          >
            <Trash2 className="h-4 w-4" />
            清空
          </button>
        </div>
      )}
    </div>
  );
}
