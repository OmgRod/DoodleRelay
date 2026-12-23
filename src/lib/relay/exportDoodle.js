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
function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = String(text || "").split(/\s+/);
  let line = "";
  let cursor = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, cursor);
      cursor += lineHeight;
      line = word;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, x, cursor);
  return cursor + lineHeight;
}

/** Renders a whole prompt -> drawing -> guess chain onto one shareable image. */
export function renderChainCanvas(book, nameOf = () => "Someone") {
  const pages = book?.pages || [];
  const width = 900;
  const pad = 32;
  const innerWidth = width - pad * 2;
  const blocks = pages.map((page) => (page.kind === "draw" ? 340 : 104));
  const height = pad * 2 + 64 + blocks.reduce((sum, h) => sum + h + 16, 0) + 24;
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#FAF9FF";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#2C2249";
  ctx.font = "700 28px system-ui, sans-serif";
  ctx.fillText("Doodle Relay", pad, pad + 26);
  ctx.font = "500 15px system-ui, sans-serif";
  ctx.fillStyle = "#6B6482";
  ctx.fillText("The chain, from prompt to final guess", pad, pad + 50);
  let y = pad + 68;
  pages.forEach((page, i) => {
    const blockHeight = blocks[i];
    ctx.fillStyle = "#FFFFFF";
    ctx.strokeStyle = "#E4E0F0";
    ctx.lineWidth = 2;
    if (typeof ctx.roundRect === "function") {
      ctx.beginPath();
      ctx.roundRect(pad, y, innerWidth, blockHeight, 18);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillRect(pad, y, innerWidth, blockHeight);
      ctx.strokeRect(pad, y, innerWidth, blockHeight);
    }
    const action = page.kind === "prompt" ? "wrote the prompt" : page.kind === "draw" ? "drew this" : "guessed";
    ctx.fillStyle = "#6B6482";
    ctx.font = "700 12px system-ui, sans-serif";
    ctx.fillText(`${String(i + 1).padStart(2, "0")} · ${nameOf(page.seat)} ${action}`, pad + 18, y + 24);
    if (page.kind === "draw") {
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(pad + 18, y + 36, innerWidth - 36, blockHeight - 54);
      ctx.strokeStyle = "#E4E0F0";
      ctx.strokeRect(pad + 18, y + 36, innerWidth - 36, blockHeight - 54);
      ctx.save();
      ctx.translate(pad + 18, y + 36);
      paintStrokes(ctx, page.drawing || page.strokes, innerWidth - 36, blockHeight - 54, page.ar);
      ctx.restore();
    } else {
      ctx.fillStyle = "#2C2249";
      ctx.font = "700 24px system-ui, sans-serif";
      wrapText(ctx, `“${page.text || "-"}”`, pad + 18, y + 62, innerWidth - 36, 30);
    }
    y += blockHeight + 16;
  });
  return canvas;
}

export function downloadChain(book, nameOf) {
  const canvas = renderChainCanvas(book, nameOf);
  downloadCanvas(canvas, "doodle-relay-chain.png");
}

export async function copyChainImage(book, nameOf) {
  const canvas = renderChainCanvas(book, nameOf);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Could not render the image");
  if (!navigator.clipboard || typeof ClipboardItem === "undefined") {
    throw new Error("Image copy is not supported in this browser");
  }
  await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
  return true;
}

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