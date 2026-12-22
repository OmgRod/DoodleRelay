/**
 * Returns a sliced copy of `strokes` up to `pointLimit` points total,
 * so drawings animate smoothly point-by-point like a live hand drawing.
 */
export function totalStrokePoints(strokes = []) {
  let total = 0;
  for (const s of strokes) {
    total += Math.floor((s?.p?.length || 0) / 2);
  }
  return total;
}

export function sliceStrokesByPoints(strokes = [], pointLimit = 0) {
  if (!strokes.length || pointLimit <= 0) return [];
  const out = [];
  let remaining = pointLimit;

  for (const s of strokes) {
    const pts = s?.p || [];
    const count = Math.floor(pts.length / 2);
    if (count <= 0) continue;

    if (remaining >= count) {
      out.push(s);
      remaining -= count;
    } else if (remaining > 0) {
      out.push({ ...s, p: pts.slice(0, remaining * 2) });
      remaining = 0;
      break;
    } else {
      break;
    }
  }

  return out;
}
