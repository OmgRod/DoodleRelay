export const PALETTE = [
  "#2C2249",
  "#FF488A",
  "#FF923E",
  "#FFCE48",
  "#2ED598",
  "#4298ED",
  "#A35BE0",
  "#FAFAFF",
];

export const COLOR_NAMES = [
  "Ink",
  "Pink",
  "Orange",
  "Yellow",
  "Mint",
  "Blue",
  "Purple",
  "White",
];

export const SIZES = [0.007, 0.015, 0.028];

export function strokeWidth(size, width) {
  return Math.max(1.5, (SIZES[size] ?? SIZES[1]) * width);
}

/**
 * Fits a drawing's own aspect ratio inside the surface it is shown on, so a
 * doodle made on a phone never looks squashed on a laptop.
 */
export function fitBox(w, h, ar) {
  if (!w || !h) return { x: 0, y: 0, w: w || 0, h: h || 0 };
  const ratio = Number(ar);
  if (!Number.isFinite(ratio) || ratio <= 0 || Math.abs(w / h - ratio) < 0.02) {
    return { x: 0, y: 0, w, h };
  }
  if (ratio > w / h) {
    const boxH = w / ratio;
    return { x: 0, y: (h - boxH) / 2, w, h: boxH };
  }
  const boxW = h * ratio;
  return { x: (w - boxW) / 2, y: 0, w: boxW, h };
}

export function paintStrokes(ctx, strokes, w, h, ar) {
  if (!ctx || !w || !h) return;
  const box = fitBox(w, h, ar);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const stroke of strokes || []) {
    if (!stroke || !Array.isArray(stroke.p) || stroke.p.length < 2) continue;
    ctx.strokeStyle = strokeColor(stroke);
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = strokeWidth(stroke.s, box.w);
    if (stroke.p.length === 2) {
      ctx.beginPath();
      ctx.arc(box.x + stroke.p[0] * box.w, box.y + stroke.p[1] * box.h, ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.beginPath();
    ctx.moveTo(box.x + stroke.p[0] * box.w, box.y + stroke.p[1] * box.h);
    for (let i = 2; i < stroke.p.length; i += 2) {
      ctx.lineTo(box.x + stroke.p[i] * box.w, box.y + stroke.p[i + 1] * box.h);
    }
    ctx.stroke();
  }
}

/** Resolve the colour for a stroke: a saved hex colour overrides the palette index. */
export function strokeColor(stroke) {
  if (stroke && typeof stroke.hex === "string" && stroke.hex) return stroke.hex;
  return PALETTE[stroke == null ? 0 : stroke.c] || PALETTE[0];
}