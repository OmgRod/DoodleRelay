import { Undo2, Trash2 } from "lucide-react";
import { PALETTE, COLOR_NAMES, SIZES } from "@/lib/relay/palette";

export default function DrawToolbar({ color, size, onColor, onSize, onUndo, onClear, canUndo }) {
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-2xl border border-ink/10 bg-white p-2">
      <div className="flex items-center gap-1 sm:gap-1.5">
        {PALETTE.map((hex, i) => (
          <button
            key={hex}
            type="button"
            aria-label={COLOR_NAMES[i]}
            onClick={() => onColor(i)}
            className={`h-6 w-6 rounded-full border transition sm:h-7 sm:w-7 ${
              color === i
                ? "scale-110 border-ink/60 ring-2 ring-ink/15"
                : "border-ink/15 hover:scale-105"
            }`}
            style={{ backgroundColor: hex }}
          />
        ))}
      </div>

      <div className="flex items-center gap-1">
        {SIZES.map((s, i) => (
          <button
            key={s}
            type="button"
            aria-label={`Brush ${i + 1}`}
            onClick={() => onSize(i)}
            className={`grid h-7 w-7 place-items-center rounded-full border transition ${
              size === i ? "border-ink/60 bg-ink/5" : "border-transparent hover:bg-ink/5"
            }`}
          >
            <span
              className="rounded-full bg-ink"
              style={{ width: 4 + i * 5, height: 4 + i * 5 }}
            />
          </button>
        ))}
      </div>

      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          className="grid h-7 w-7 place-items-center rounded-full text-ink/60 transition hover:bg-ink/5 disabled:opacity-30"
          aria-label="Undo"
        >
          <Undo2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onClear}
          disabled={!canUndo}
          className="grid h-7 w-7 place-items-center rounded-full text-ink/60 transition hover:bg-ink/5 disabled:opacity-30"
          aria-label="Clear"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}