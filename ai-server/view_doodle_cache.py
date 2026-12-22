import argparse
import json
import os
import tkinter as tk
from pathlib import Path

# Matches PALETTE_RGB indices 0..7 in main.py
PALETTE_HEX = [
    "#2c2249",  # 0: INK
    "#ff488a",  # 1: PINK
    "#ff923e",  # 2: ORANGE
    "#ffce48",  # 3: YELLOW
    "#2ed598",  # 4: MINT
    "#4298ed",  # 5: BLUE
    "#a35be0",  # 6: PURPLE
    "#fafaff",  # 7: WHITE
]


def load_entries(cache_dir: Path) -> list[dict]:
    manifest_path = cache_dir / "manifest.json"
    items_dir = cache_dir / "items"

    prompt_by_id: dict[str, str] = {}
    if manifest_path.exists():
        try:
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            if isinstance(manifest, dict):
                for prompt_key, item_id in manifest.items():
                    if isinstance(item_id, str) and item_id not in prompt_by_id:
                        prompt_by_id[item_id] = str(prompt_key)
        except Exception:
            pass

    json_files = sorted(items_dir.glob("*.json")) if items_dir.exists() else []
    entries: list[dict] = []

    for path in json_files:
        item_id = path.stem
        prompt = prompt_by_id.get(item_id, item_id)
        paths = []
        parse_error = None
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                prompt = str(data.get("prompt") or prompt)
                raw_paths = data.get("paths")
                if isinstance(raw_paths, list):
                    paths = raw_paths
        except Exception as exc:
            parse_error = str(exc)

        entries.append(
            {
                "id": item_id,
                "file": path.name,
                "prompt": prompt,
                "paths": paths,
                "error": parse_error,
            }
        )

    return entries


class DoodleCacheViewer:
    def __init__(
        self,
        root: tk.Tk,
        entries: list[dict],
        src_w: int = 232,
        src_h: int = 216,
        scale: float = 2.0,
    ) -> None:
        self.root = root
        self.entries = entries
        self.src_w = src_w
        self.src_h = src_h
        self.scale = scale
        self.index = 0
        self.show_grid = False

        self.root.title("Doodle Cache Viewer")

        # Top controls
        controls = tk.Frame(root, padx=8, pady=6)
        controls.pack(fill=tk.X)

        self.prev_btn = tk.Button(controls, text="← Prev", command=self.prev_item)
        self.prev_btn.pack(side=tk.LEFT)

        self.next_btn = tk.Button(controls, text="Next →", command=self.next_item)
        self.next_btn.pack(side=tk.LEFT, padx=(4, 8))

        self.grid_btn = tk.Button(controls, text="Grid: OFF", command=self.toggle_grid)
        self.grid_btn.pack(side=tk.LEFT, padx=(0, 8))

        self.counter_lbl = tk.Label(controls, text="0 / 0")
        self.counter_lbl.pack(side=tk.LEFT)

        self.info_lbl = tk.Label(controls, text="", anchor="w", justify=tk.LEFT)
        self.info_lbl.pack(fill=tk.X, padx=(12, 0), pady=(4, 0))

        # Canvas
        canvas_w = int(self.src_w * self.scale)
        canvas_h = int(self.src_h * self.scale)
        self.canvas = tk.Canvas(
            root,
            width=canvas_w,
            height=canvas_h,
            bg="#ffffff",
            highlightthickness=1,
            highlightbackground="#cccccc",
        )
        self.canvas.pack(padx=8, pady=(0, 8))

        # Keyboard shortcuts
        root.bind("<Left>", lambda _e: self.prev_item())
        root.bind("<Right>", lambda _e: self.next_item())
        root.bind("g", lambda _e: self.toggle_grid())

        self.render()

    def prev_item(self) -> None:
        if not self.entries:
            return
        self.index = (self.index - 1) % len(self.entries)
        self.render()

    def next_item(self) -> None:
        if not self.entries:
            return
        self.index = (self.index + 1) % len(self.entries)
        self.render()

    def toggle_grid(self) -> None:
        self.show_grid = not self.show_grid
        self.grid_btn.config(text=f"Grid: {'ON' if self.show_grid else 'OFF'}")
        self.render()

    def draw_grid(self) -> None:
        w = int(self.src_w * self.scale)
        h = int(self.src_h * self.scale)
        step = max(16, int(32 * self.scale))
        for x in range(0, w, step):
            self.canvas.create_line(x, 0, x, h, fill="#ececf5")
        for y in range(0, h, step):
            self.canvas.create_line(0, y, w, y, fill="#ececf5")

    def render(self) -> None:
        self.canvas.delete("all")
        if self.show_grid:
            self.draw_grid()

        if not self.entries:
            self.counter_lbl.config(text="0 / 0")
            self.info_lbl.config(text="No JSON files found in cache/items.")
            self.canvas.create_text(
                int(self.src_w * self.scale) // 2,
                int(self.src_h * self.scale) // 2,
                text="No cached doodles found",
                fill="#666666",
            )
            return

        entry = self.entries[self.index]
        paths = entry["paths"]
        self.counter_lbl.config(text=f"{self.index + 1} / {len(self.entries)}")

        status = f" | ERROR: {entry['error']}" if entry["error"] else ""
        self.info_lbl.config(
            text=f"{entry['prompt']}  ({entry['file']}, {len(paths)} paths){status}"
        )

        drawn_paths = 0
        for path in paths:
            if not isinstance(path, dict):
                continue
            pts = path.get("points") or []
            if len(pts) < 2:
                continue

            color_idx = int(path.get("color", 0)) % len(PALETTE_HEX)
            color = PALETTE_HEX[color_idx]
            base_width = 3.0 if path.get("radius") == 3 else 2.0
            width = max(1.0, base_width * self.scale)

            coords: list[float] = []
            for pt in pts:
                if not isinstance(pt, (list, tuple)) or len(pt) < 2:
                    continue
                x = float(pt[0]) * self.scale
                y = float(pt[1]) * self.scale
                coords.extend((x, y))

            if len(coords) >= 4:
                self.canvas.create_line(
                    *coords,
                    fill=color,
                    width=width,
                    capstyle=tk.ROUND,
                    joinstyle=tk.ROUND,
                    smooth=False,
                )
                drawn_paths += 1

        if drawn_paths == 0 and not entry["error"]:
            self.canvas.create_text(
                int(self.src_w * self.scale) // 2,
                int(self.src_h * self.scale) // 2,
                text="(empty paths)",
                fill="#888888",
            )


def main() -> None:
    parser = argparse.ArgumentParser(description="Inspect cached doodle JSON strokes in Tkinter.")
    parser.add_argument("--cache-dir", default=os.getenv("CACHE_DIR", "./doodle_cache"))
    parser.add_argument("--scale", type=float, default=2.0, help="Canvas zoom factor")
    args = parser.parse_args()

    cache_dir = Path(args.cache_dir)
    entries = load_entries(cache_dir)

    root = tk.Tk()
    DoodleCacheViewer(root, entries, scale=args.scale)
    root.mainloop()


if __name__ == "__main__":
    main()
