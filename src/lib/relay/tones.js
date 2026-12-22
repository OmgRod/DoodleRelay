export const TONES = ["bg-berry", "bg-ocean", "bg-minty", "bg-tangerine", "bg-grape", "bg-ink"];

export function toneFor(index) {
  const i = Number.isFinite(index) ? Math.max(0, Math.trunc(index)) : 0;
  return TONES[i % TONES.length];
}

export function initialsOf(name) {
  const clean = String(name || "").trim();
  return clean ? clean.slice(0, 1).toUpperCase() : "?";
}