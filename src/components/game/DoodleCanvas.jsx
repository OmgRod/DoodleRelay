import { useCallback, useEffect, useRef } from "react";
import { PALETTE, paintStrokes, strokeWidth } from "@/lib/relay/palette";

export default function DoodleCanvas({ strokes, onChange, color, size, disabled, onAspect }) {
  const canvasRef = useRef(null);
  const dims = useRef({ w: 0, h: 0, dpr: 1 });
  const live = useRef(null);
  const latest = useRef(strokes);
  latest.current = strokes;

  const repaint = useCallback(() => {
    const canvas = canvasRef.current;
    const d = dims.current;
    if (!canvas || !d.w) return;
    const ctx = canvas.getContext("2d");
    ctx.setTransform(d.dpr, 0, 0, d.dpr, 0, 0);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, d.w, d.h);
    paintStrokes(ctx, latest.current, d.w, d.h);
    if (live.current) paintStrokes(ctx, [live.current], d.w, d.h);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const measure = () => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      dims.current = { w: rect.width, h: rect.height, dpr };
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      if (onAspect) onAspect(Math.round((rect.width / rect.height) * 100) / 100);
      repaint();
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [repaint]);

  useEffect(() => {
    repaint();
  }, [strokes, repaint]);

  const point = (event) => {
    const rect = canvasRef.current.getBoundingClientRect();
    return [
      Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
      Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)),
    ];
  };

  const segment = (from, to, c, s, hex) => {
    const canvas = canvasRef.current;
    const d = dims.current;
    const ctx = canvas.getContext("2d");
    ctx.strokeStyle = typeof c === "string" ? c : PALETTE[c];
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = strokeWidth(s, d.w);
    ctx.beginPath();
    ctx.moveTo(from[0] * d.w, from[1] * d.h);
    ctx.lineTo(to[0] * d.w, to[1] * d.h);
    ctx.stroke();
  };

  const start = (event) => {
    if (disabled) return;
    event.preventDefault();
    try {
      canvasRef.current.setPointerCapture(event.pointerId);
    } catch {
      /* capture is a nicety; drawing still works without it */
    }
    const p = point(event);
    const strokeColor = typeof color === "string" ? color : undefined;
    const strokeIndex = typeof color === "string" ? -1 : color;
    live.current = { c: strokeIndex, s: size, p: [p[0], p[1]], ...(strokeColor ? { hex: strokeColor } : {}) };
    segment(p, [p[0] + 0.0006, p[1] + 0.0006], color, size, strokeColor);
  };

  const move = (event) => {
    const stroke = live.current;
    if (!stroke) return;
    const p = point(event);
    const n = stroke.p.length;
    const last = [stroke.p[n - 2], stroke.p[n - 1]];
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.0035) return;
    if (n > 3000) return;
    stroke.p.push(p[0], p[1]);
    segment(last, p, stroke.c, stroke.s, stroke.hex);
  };

  const end = () => {
    const stroke = live.current;
    live.current = null;
    if (!stroke || stroke.p.length < 2) return;
    onChange([...latest.current, stroke]);
  };

  return (
    <div className="relative h-full w-full overflow-hidden rounded-2xl border border-ink/10 bg-[#FAFAFF]">
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full touch-none"
        style={{ cursor: disabled ? "default" : "crosshair" }}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onPointerLeave={end}
      />
    </div>
  );
}