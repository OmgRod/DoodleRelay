import { paintStrokes } from "./palette";

function makeCanvas(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function safeName(text) {
  return String(text || "doodle")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "doodle";
}

export function downloadCanvas(canvas, filename) {
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }, "image/png");
}

export function downloadDoodle(doodle) {
  const canvas = makeCanvas(1000, 800);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#FAFAFF";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  paintStrokes(ctx, doodle.strokes, canvas.width, canvas.height, doodle.ar);
  downloadCanvas(canvas, `doodle-${safeName(doodle.prompt)}.png`);
}

/** One contact sheet with every doodle on it, so a whole game downloads at once. */
export function downloadDoodleSheet(doodles) {
  const items = (doodles || []).slice(0, 24);
  if (!items.length) return;
  const cols = 3;
  const cell = 400;
  const label = 44;
  const pad = 22;
  const rows = Math.ceil(items.length / cols);
  const canvas = makeCanvas(cols * cell + pad * (cols + 1), rows * (cell + label) + pad * (rows + 1));
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#FAF9FF";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  items.forEach((doodle, i) => {
    const x = pad + (i % cols) * (cell + pad);
    const y = pad + Math.floor(i / cols) * (cell + label + pad);
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(x, y, cell, cell);
    ctx.save();
    ctx.translate(x, y);
    paintStrokes(ctx, doodle.strokes, cell, cell, doodle.ar);
    ctx.restore();
    ctx.fillStyle = "#2C2249";
    ctx.font = "600 20px system-ui, sans-serif";
    ctx.fillText(String(doodle.prompt || "Untitled").slice(0, 34), x + 4, y + cell + 28);
  });

  downloadCanvas(canvas, "doodle-relay-my-doodles.png");
}