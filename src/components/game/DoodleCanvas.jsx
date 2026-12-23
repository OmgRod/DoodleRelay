import { useCallback, useEffect, useRef } from "react";
import { PALETTE, paintStrokes, strokeWidth } from "@/lib/relay/palette";
import { sfx } from "@/lib/relay/sfx";

function liveColor(c) {
  return typeof c === "string" ? c : PALETTE[c];
}

export default function DoodleCanvas({
  strokes,
  onChange,
  color,
  size,
  disabled,
  onAspect,
  invisibleInk = false,
  oneLine = false,
  shakyBrush = false,
  mirrorMode = false,
}) {
  const canvasRef = useRef(null);
  const dims = useRef({ w: 0, h: 0, dpr: 1 });
  const live = useRef(null);
  const latest = useRef(strokes);
  const editingRef = useRef(false);
  const fadeTimer = useRef(null);
  const mods = useRef({ invisibleInk, oneLine, shakyBrush, mirrorMode });
  latest.current = strokes;
  mods.current = { invisibleInk, oneLine, shakyBrush, mirrorMode };

  const clearFadeTimer = () => {
    if (fadeTimer.current) {
      clearTimeout(fadeTimer.current);
      fadeTimer.current = null;
    }
  };

  const repaint = useCallback(() => {
    const canvas = canvasRef.current;
    const d = dims.current;
    if (!canvas || !d.w) return;
    const ctx = canvas.getContext("2d");
    ctx.setTransform(d.dpr, 0, 0, d.dpr, 0, 0);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, d.w, d.h);
    if (mods.current.invisibleInk) {
      if (live.current) paintStrokes(ctx, [live.current], d.w, d.h);
      return;
    }
    paintStrokes(ctx, latest.current, d.w, d.h);
    if (live.current) paintStrokes(ctx, [live.current], d.w, d.h);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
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
    return () => {
      observer.disconnect();
      clearFadeTimer();
    };
  }, [repaint, onAspect]);

  useEffect(() => {
    repaint();
  }, [strokes, repaint, invisibleInk]);

  const point = (event) => {
    const rect = canvasRef.current.getBoundingClientRect();
    let x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    let y = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
    if (mods.current.shakyBrush) {
      x = Math.max(0, Math.min(1, x + (Math.random() - 0.5) * 0.03));
      y = Math.max(0, Math.min(1, y + (Math.random() - 0.5) * 0.03));
    }
    return [x, y];
  };

  const segment = (from, to, c, s) => {
    const canvas = canvasRef.current;
    const d = dims.current;
    if (!canvas || !d.w) return;
    const ctx = canvas.getContext("2d");
    const line = (a, b) => {
      ctx.strokeStyle = liveColor(c);
      ctx.fillStyle = ctx.strokeStyle;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.lineWidth = strokeWidth(s, d.w);
      ctx.beginPath();
      ctx.moveTo(a[0] * d.w, a[1] * d.h);
      ctx.lineTo(b[0] * d.w, b[1] * d.h);
      ctx.stroke();
    };
    line(from, to);
    if (mods.current.mirrorMode) {
      line([1 - from[0], from[1]], [1 - to[0], to[1]]);
    }
  };

  const touchFade = () => {
    if (!mods.current.invisibleInk) return;
    clearFadeTimer();
    fadeTimer.current = setTimeout(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      if (live.current) return;
      repaint();
    }, 1000);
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
    sfx.scribble();
    const strokeColor = typeof color === "string" ? color : undefined;
    const strokeIndex = typeof color === "string" ? -1 : color;
    if (mods.current.oneLine && latest.current.length > 0) {
      const last = latest.current[latest.current.length - 1];
      const lastPts = Array.isArray(last?.p) ? last.p : [];
      editingRef.current = true;
      live.current = {
        c: last?.hex ? -1 : last?.c ?? 0,
        s: last?.s ?? size,
        ...(last?.hex ? { hex: last.hex } : strokeColor ? { hex: strokeColor } : {}),
        p: [...lastPts, p[0], p[1]],
      };
      const prev = [lastPts[lastPts.length - 2] ?? p[0], lastPts[lastPts.length - 1] ?? p[1]];
      segment(prev, p, live.current.hex || live.current.c, live.current.s);
    } else {
      editingRef.current = false;
      live.current = {
        c: strokeIndex,
        s: size,
        p: [p[0], p[1]],
        ...(strokeColor ? { hex: strokeColor } : {}),
      };
      segment(p, [p[0] + 0.0006, p[1] + 0.0006], color, size);
    }
    touchFade();
  };

  const move = (event) => {
    const stroke = live.current;
    if (!stroke) return;
    const p = point(event);
    const n = stroke.p.length;
    const last = [stroke.p[n - 2], stroke.p[n - 1]];
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.0035) return;
    if (n > 6000) return;
    stroke.p.push(p[0], p[1]);
    segment(last, p, stroke.hex || stroke.c, stroke.s);
    sfx.scribble();
    touchFade();
  };

  const end = () => {
    const stroke = live.current;
    const wasEditing = editingRef.current;
    live.current = null;
    editingRef.current = false;
    if (!stroke || stroke.p.length < 2) {
      touchFade();
      return;
    }
    const finalized = [{ ...stroke, p: stroke.p.slice() }];
    if (mods.current.mirrorMode) {
      const mirroredP = [];
      for (let i = 0; i + 1 < stroke.p.length; i += 2) {
        mirroredP.push(1 - stroke.p[i], stroke.p[i + 1]);
      }
      finalized.push({ ...stroke, p: mirroredP });
      if (mods.current.oneLine && wasEditing) {
        // Mirror copy of a continued one-line stroke is kept as its own stroke.
      }
    }
    if (wasEditing) {
      onChange([...latest.current.slice(0, -1), ...finalized]);
    } else {
      onChange([...latest.current, ...finalized]);
    }
    if (mods.current.invisibleInk) {
      clearFadeTimer();
      fadeTimer.current = setTimeout(() => {
        repaint();
      }, 1000);
    }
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
