"""Compact image features shared by the guess index builder and the guess endpoint."""

import re

import cv2
import numpy as np
from PIL import Image

# Matches Theme.PALETTE_RGBA indices 0..7 (7 is white background)
PALETTE_RGB = np.array(
    [
        [44, 34, 73],     # 0: INK (dark)
        [255, 72, 138],   # 1: PINK
        [255, 146, 62],   # 2: ORANGE
        [255, 206, 72],   # 3: YELLOW
        [46, 213, 152],   # 4: MINT
        [66, 152, 237],   # 5: BLUE
        [163, 91, 224],   # 6: PURPLE
    ],
    dtype=np.uint8,
)

FEATURE_SIZE = 20
SHAPE_DIM = FEATURE_SIZE * FEATURE_SIZE
COLOR_DIM = len(PALETTE_RGB)
FEATURE_DIM = SHAPE_DIM + COLOR_DIM
COLOR_WEIGHT = 0.35


def feature_for_image(img: Image.Image) -> np.ndarray:
    """Return a normalized feature vector: bbox-cropped ink shape + palette histogram."""
    arr = np.asarray(img.convert("RGB"), dtype=np.uint8)
    ink_strength = (255 - arr).max(axis=2)
    mask = ink_strength > 24
    if float(mask.mean()) < 0.002:
        return np.zeros(FEATURE_DIM, dtype=np.float32)

    ys, xs = np.where(mask)
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    x0, x1 = int(xs.min()), int(xs.max()) + 1

    crop_mask = mask[y0:y1, x0:x1]
    crop_ink = ink_strength[y0:y1, x0:x1].astype(np.float32) / 255.0
    # Keep the background clean so the shape stays comparable after resizing.
    crop_ink = np.where(crop_mask, crop_ink, 0.0)
    shape = cv2.resize(crop_ink, (FEATURE_SIZE, FEATURE_SIZE), interpolation=cv2.INTER_AREA)
    shape = shape.reshape(-1)

    pixels = arr[y0:y1, x0:x1][crop_mask].astype(np.float32)
    palette = PALETTE_RGB.astype(np.float32)
    dists = np.sum((pixels[:, None, :] - palette[None, :, :]) ** 2, axis=2)
    nearest = np.argmin(dists, axis=1)
    hist = np.bincount(nearest, minlength=COLOR_DIM).astype(np.float32)
    hist /= max(1.0, float(hist.sum()))

    feat = np.concatenate([shape, hist * COLOR_WEIGHT])
    norm = float(np.linalg.norm(feat))
    if norm > 0.0:
        feat /= norm
    return feat.astype(np.float32)


def render_paths_array(paths: list[dict], width: int = 232, height: int = 216) -> np.ndarray:
    """Render cached paths to an RGB array (same look as main.render_strokes_to_image)."""
    canvas = np.full((height, width, 3), 255, dtype=np.uint8)
    for path in paths or []:
        pts = path.get("points") or []
        if len(pts) < 2:
            continue
        raw_hex = path.get("hex")
        if isinstance(raw_hex, str) and re.match(r"^#[0-9a-fA-F]{6}$", raw_hex.strip()):
            value = raw_hex.strip()
            color = (int(value[1:3], 16), int(value[3:5], 16), int(value[5:7], 16))
        else:
            color_idx = int(path.get("color", 0)) % len(PALETTE_RGB)
            color = tuple(int(v) for v in PALETTE_RGB[color_idx])
        thickness = 3 if path.get("radius") == 3 else 2
        arr = np.array([[int(p[0]), int(p[1])] for p in pts], dtype=np.int32).reshape(-1, 1, 2)
        cv2.polylines(canvas, [arr], isClosed=False, color=color, thickness=thickness)
    return canvas
