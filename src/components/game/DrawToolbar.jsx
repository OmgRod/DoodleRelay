import { useState } from "react";
import { Undo2, Trash2, Palette } from "lucide-react";
import { PALETTE, COLOR_NAMES, SIZES } from "@/lib/relay/palette";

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
  palettes = [],
  paletteKey = "default",
  onPaletteChange,
  noUndo = false,
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const activePalette = palettes.find((item) => item.key === paletteKey);
  const canSwitchPalette = palettes.length > 1 && typeof onPaletteChange === "function";

  return (
    <div className="relative flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-2xl border border-ink/10 bg-white p-2">
      <div className="flex min-w-0 items-center gap-1 sm:gap-1.5">
        {canSwitchPalette && (
          <div className="relative">
            <button
              type="button"
              onClick={() => setPickerOpen((open) => !open)}
              aria-label="Switch brush palette"
              aria-expanded={pickerOpen}
              title={activePalette ? `Palette: ${activePalette.name}` : "Brush palette"}
              className="inline-flex h-6 items-center gap-1 rounded-full border border-ink/15 bg-white px-2 text-[0.6rem] font-semibold text-ink/65 transition hover:border-ink/40 hover:text-ink sm:h-7"
            >
              <Palette className="h-3 w-3" />
              <span className="hidden max-w-24 truncate sm:inline">{activePalette?.name || "Palette"}</span>
            </button>
            {pickerOpen && (
              <>
                <button
                  type="button"
                  aria-label="Close palette list"
                  className="fixed inset-0 z-30 cursor-default"
                  onClick={() => setPickerOpen(false)}
                />
                <div className="absolute bottom-full left-0 z-40 mb-2 w-64 max-w-[85vw] rounded-2xl border border-ink/10 bg-white p-2 shadow-[0_18px_40px_-18px_rgba(44,34,73,0.45)]">
                  <p className="px-1 pb-1.5 text-[0.55rem] font-bold uppercase tracking-[0.16em] text-ink/40">
                    Brush palettes
                  </p>
                  <div className="max-h-60 space-y-1 overflow-y-auto">
                    {palettes.map((item) => {
                      const active = item.key === paletteKey;
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => {
                            onPaletteChange(item.key);
                            setPickerOpen(false);
                          }}
                          className={`flex w-full items-center gap-2 rounded-xl border px-2 py-1.5 text-left transition ${
                            active
                              ? "border-ink/40 bg-ink/5"
                              : "border-transparent hover:border-ink/15 hover:bg-ink/[0.03]"
                          }`}
                        >
                          <span className="flex shrink-0 items-center gap-0.5">
                            {item.colors.slice(0, 8).map((hex, i) => (
                              <span
                                key={`${item.key}-${i}`}
                                className="h-3 w-3 rounded-full border border-ink/10"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </span>
                          <span className="min-w-0 flex-1 truncate text-xs font-semibold text-ink/75">
                            {item.name}
                          </span>
                          {active && <span className="text-[0.55rem] font-bold uppercase text-ink/45">On</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>
        )}
        {palette.map((hex, i) => (
          <button
            key={`${hex}-${i}`}
            type="button"
            aria-label={colorNames[i] || `Colour ${i + 1}`}
            onClick={() => onColor(hex)}
            className={`h-6 w-6 rounded-full border transition sm:h-7 sm:w-7 ${
              (typeof color === "string" ? color.toLowerCase() === hex.toLowerCase() : color === i)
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
