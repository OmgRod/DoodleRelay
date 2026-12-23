import { useState } from "react";
import { Undo2, Trash2, Palette } from "lucide-react";
import { PALETTE, COLOR_NAMES, SIZES, strokeColor } from "@/lib/relay/palette";

export default function DrawToolbar({
  color,
  size,
  onColor,
  onSize,
  onUndo,
  onClear,
  canUndo,
  palette = PALETTE,
  colorNames = COLOR_NAMES,
  useHex = false,
  noUndo = false,
}) {
  const [customOpen, setCustomOpen] = useState(false);
  const [customColor, setCustomColor] = useState("#000000");

  const activeColor = typeof color === "string" ? color : palette[color] || palette[0];

  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-2xl border border-ink/10 bg-white p-2">
      <div className="flex items-center gap-1 sm:gap-1.5">
        {palette.map((hex, i) => (
          <button
            key={`${hex}-${i}`}
            type="button"
            aria-label={colorNames[i] || `Colour ${i + 1}`}
            onClick={() => {
              setCustomOpen(false);
              onColor(useHex ? hex : i);
            }}
            className={`h-6 w-6 rounded-full border transition sm:h-7 sm:w-7 ${
              (typeof color === "string" ? color.toLowerCase() === hex.toLowerCase() : color === i)
                ? "scale-110 border-ink/60 ring-2 ring-ink/15"
                : "border-ink/15 hover:scale-105"
            }`}
            style={{ backgroundColor: hex }}
          />
        ))}
        <button
          type="button"
          aria-label="Custom colour"
          onClick={() => setCustomOpen(true)}
          className={`h-6 w-6 rounded-full border transition sm:h-7 sm:w-7 ${
            typeof color === "string"
              ? "scale-110 border-ink/60 ring-2 ring-ink/15"
              : "border-ink/15 hover:scale-105"
          }`}
          style={{ backgroundColor: activeColor }}
          title="Pick any colour"
        >
          <Palette className="h-3 w-3" />
        </button>
        {customOpen && (
          <div className="flex items-center gap-2">
            <label className="text-[0.6rem] font-semibold text-ink/60 uppercase tracking-wider">Custom</label>
            <input
              type="color"
              value={customColor}
              onChange={(e) => setCustomColor(e.target.value)}
              className="h-6 w-8 rounded-full border-0 bg-transparent cursor-pointer"
            />
            <button
              type="button"
              onClick={() => {
                setCustomOpen(false);
                onColor(customColor);
              }}
              className="rounded-full px-2 py-1 text-[0.6rem] font-semibold text-ink bg-ink/5 hover:bg-ink/10"
            >
              Use
            </button>
          </div>
        )}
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

      {!noUndo && (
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
      )}
    </div>
  );
}
