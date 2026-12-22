import argparse
import hashlib
import json
import os
import time
from pathlib import Path

import cv2
import numpy as np
import torch
from diffusers import AutoPipelineForText2Image, EulerDiscreteScheduler

from prompt_bank import iter_all_prompts, normalize_prompt

PALETTE_RGB = np.array(
    [
        [44, 34, 73],     # 0: INK (dark)
        [255, 72, 138],   # 1: PINK
        [255, 146, 62],   # 2: ORANGE
        [255, 206, 72],   # 3: YELLOW
        [46, 213, 152],   # 4: MINT
        [66, 152, 237],   # 5: BLUE
        [163, 91, 224],   # 6: PURPLE
        [250, 250, 255],  # 7: WHITE
    ],
    dtype=np.float32,
)
INK_PALETTE_RGB = PALETTE_RGB[:7]


def fresh_euler_scheduler(base_scheduler: EulerDiscreteScheduler) -> EulerDiscreteScheduler:
    return EulerDiscreteScheduler.from_config(base_scheduler.config)


def nearest_palette_index(rgb: np.ndarray) -> int:
    if float(rgb.mean()) > 235.0:
        return 0
    max_c = float(rgb.max())
    min_c = float(rgb.min())
    if max_c < 95.0 and (max_c - min_c) < 28.0:
        return 0
    colored_dists = np.sum((INK_PALETTE_RGB[1:] - rgb) ** 2, axis=1)
    best_colored_idx = int(np.argmin(colored_dists)) + 1
    best_colored_dist = float(colored_dists[best_colored_idx - 1])
    ink_dist = float(np.sum((INK_PALETTE_RGB[0] - rgb) ** 2))
    if (max_c - min_c) < 24.0 and ink_dist < best_colored_dist * 1.15:
        return 0
    return best_colored_idx


def sample_contour_color(rgb_small: np.ndarray, contour: np.ndarray, out_w: int, out_h: int) -> int:
    mask = np.zeros((out_h, out_w), dtype=np.uint8)
    cv2.drawContours(mask, [contour], -1, 255, thickness=3)
    pixels = rgb_small[mask == 255].astype(np.float32)
    if len(pixels) == 0:
        return 0
    luma = pixels.mean(axis=1)
    ink_pixels = pixels[luma < 225.0]
    pool = ink_pixels if len(ink_pixels) > 0 else pixels
    max_c = pool.max(axis=1)
    min_c = pool.min(axis=1)
    vivid = pool[(max_c - min_c) >= 35.0]
    sample = np.median(vivid if len(vivid) >= max(3, len(pool) // 4) else pool, axis=0)
    return nearest_palette_index(sample)


def resample_polyline(pts: np.ndarray, max_pts: int) -> list[list[int]]:
    if len(pts) <= max_pts:
        return [[int(x), int(y)] for x, y in pts]
    indices = np.linspace(0, len(pts) - 1, max_pts).astype(int)
    return [[int(x), int(y)] for x, y in pts[indices]]


def image_to_gartic_paths(pil_img, out_w=232, out_h=216, max_paths=80, max_pts=64):
    rgb_img = np.array(pil_img.convert("RGB"))
    rgb_small = cv2.resize(rgb_img, (out_w, out_h), interpolation=cv2.INTER_AREA)
    gray = cv2.cvtColor(rgb_small, cv2.COLOR_RGB2GRAY)
    blur = cv2.GaussianBlur(gray, (3, 3), 0)
    edges = cv2.adaptiveThreshold(
        blur, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY_INV, 11, 6
    )
    hsv = cv2.cvtColor(rgb_small, cv2.COLOR_RGB2HSV)
    sat_edges = cv2.Canny(hsv[:, :, 1], 60, 150)
    combined = cv2.bitwise_or(edges, sat_edges)
    combined = cv2.morphologyEx(combined, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))

    contours, _ = cv2.findContours(combined, cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE)
    contours = sorted(contours, key=lambda c: cv2.arcLength(c, False), reverse=True)

    paths = []
    for c in contours:
        if len(paths) >= max_paths or cv2.arcLength(c, False) < 14:
            continue
        color_idx = sample_contour_color(rgb_small, c, out_w, out_h)
        approx = cv2.approxPolyDP(c, epsilon=1.5, closed=False).reshape(-1, 2)
        pts = resample_polyline(approx, max_pts=max_pts)
        if len(pts) >= 2:
            paths.append({"color": color_idx, "radius": 3 if color_idx == 0 else 2, "points": pts})
    return paths


def prompt_key_to_id(key: str) -> str:
    return hashlib.sha256(key.encode("utf-8")).hexdigest()[:16]


def load_manifest(manifest_path: Path) -> dict[str, str]:
    if not manifest_path.exists():
        return {}
    try:
        data = json.loads(manifest_path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def save_manifest(manifest_path: Path, manifest: dict[str, str]) -> None:
    tmp = manifest_path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(manifest, separators=(",", ":")), encoding="utf-8")
    tmp.replace(manifest_path)


def main() -> None:
    parser = argparse.ArgumentParser(description="Pre-generate DoodleRelay cache.")
    parser.add_argument("--cache-dir", default=os.getenv("CACHE_DIR", "./doodle_cache"))
    parser.add_argument("--model-id", default=os.getenv("MODEL_ID", "stabilityai/sd-turbo"))
    parser.add_argument("--device", default="cuda" if torch.cuda.is_available() else "cpu")
    parser.add_argument("--steps", type=int, default=2)
    parser.add_argument("--limit", type=int, default=0, help="0 = all prompts")
    parser.add_argument("--save-png", action="store_true", help="Also save PNGs (much larger on disk)")
    parser.add_argument("--flush-every", type=int, default=25)
    args = parser.parse_args()

    cache_dir = Path(args.cache_dir)
    items_dir = cache_dir / "items"
    items_dir.mkdir(parents=True, exist_ok=True)
    manifest_path = cache_dir / "manifest.json"
    manifest = load_manifest(manifest_path)

    dtype = torch.float16 if args.device.startswith("cuda") else torch.float32
    print(f"Loading {args.model_id} on {args.device} ({dtype})...")
    pipe = AutoPipelineForText2Image.from_pretrained(args.model_id, torch_dtype=dtype).to(args.device)
    pipe.set_progress_bar_config(disable=True)

    prompts = iter_all_prompts()
    if args.limit > 0:
        prompts = prompts[: args.limit]

    total = len(prompts)
    done = 0
    skipped = 0
    t0 = time.time()

    for idx, raw_prompt in enumerate(prompts, start=1):
        key = normalize_prompt(raw_prompt)
        item_id = manifest.get(key) or prompt_key_to_id(key)
        json_path = items_dir / f"{item_id}.json"
        png_path = items_dir / f"{item_id}.png"

        if json_path.exists() and (not args.save_png or png_path.exists()):
            manifest[key] = item_id
            skipped += 1
            continue

        styled_prompt = (
            f"clean recognizable colored ink illustration of {raw_prompt}, "
            "bold outlines, flat colors, centered subject, plain white background, no text"
        )
        pipe.scheduler = fresh_euler_scheduler(pipe.scheduler)
        with torch.inference_mode():
            image = pipe(
                prompt=styled_prompt,
                num_inference_steps=max(1, args.steps),
                guidance_scale=0.0,
                width=512,
                height=512,
            ).images[0]

        paths = image_to_gartic_paths(image, out_w=232, out_h=216)
        payload = {"prompt": raw_prompt, "key": key, "paths": paths}
        json_path.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")

        if args.save_png:
            image.save(png_path, optimize=True)

        manifest[key] = item_id
        done += 1

        if done % args.flush_every == 0:
            save_manifest(manifest_path, manifest)
            elapsed = max(0.001, time.time() - t0)
            rate = done / elapsed
            print(f"[{idx}/{total}] generated={done} skipped={skipped} ({rate:.2f} img/s)")

    save_manifest(manifest_path, manifest)
    print(f"Finished. Total manifest entries: {len(manifest)}, newly generated: {done}")


if __name__ == "__main__":
    main()
