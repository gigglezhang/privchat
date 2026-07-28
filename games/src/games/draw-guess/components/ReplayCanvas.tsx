"use client";

import { useEffect, useRef } from "react";
import type { Stroke } from "@/games/draw-guess/protocol";
import { drawStroke } from "@/games/draw-guess/canvas-draw";

export default function ReplayCanvas({
  strokes,
  durationMs = 4500,
}: {
  strokes: Stroke[];
  durationMs?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const rect = wrap.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const w = canvas.width / dpr;
    const h = canvas.height / dpr;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);

    const timers: ReturnType<typeof setTimeout>[] = [];
    const n = strokes.length;
    const step = n > 0 ? durationMs / n : 0;
    strokes.forEach((stroke, i) => {
      timers.push(setTimeout(() => drawStroke(ctx, stroke, w, h), i * step));
    });
    return () => timers.forEach(clearTimeout);
  }, [strokes, durationMs]);

  return (
    <div ref={wrapRef} className="relative h-full w-full overflow-hidden rounded-xl">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
    </div>
  );
}
