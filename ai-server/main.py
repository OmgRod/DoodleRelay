import base64
import io
import os
import threading
from typing import Any

import cv2
import numpy as np
import torch
from diffusers import AutoPipelineForText2Image, EulerDiscreteScheduler
from fastapi import FastAPI
from PIL import Image
from pydantic import BaseModel, Field
import uvicorn

app = FastAPI()

MODEL_ID = os.getenv("MODEL_ID", "stabilityai/sd-turbo")
DEVICE = os.getenv("DEVICE", "cpu")
ENABLE_CAPTIONING = os.getenv("ENABLE_CAPTIONING", "1") == "1"
CAPTION_MODEL_ID = os.getenv("CAPTION_MODEL_ID", "Salesforce/blip-image-captioning-base")

PIPE_LOCK = threading.Lock()
CAPTION_LOCK = threading.Lock()

print(f"Loading {MODEL_ID} on {DEVICE}...")
pipe = AutoPipelineForText2Image.from_pretrained(
    MODEL_ID,
    torch_dtype=torch.float32,
).to(DEVICE)
pipe.set_progress_bar_config(disable=True)
print("SD-Turbo ready on http://0.0.0.0:7865")

# Matches gartic.Theme.PALETTE_RGBA indices 0..7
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

_caption_processor = None
_caption_model = None


def get_captioner():
    global _caption_processor, _caption_model
    if not ENABLE_CAPTIONING:
        return None, None
    if _caption_model is None:
        from transformers import BlipForConditionalGeneration, BlipProcessor

        print(f"Loading captioner {CAPTION_MODEL_ID} on {DEVICE}...")
        _caption_processor = BlipProcessor.from_pretrained(CAPTION_MODEL_ID)
        _caption_model = BlipForConditionalGeneration.from_pretrained(
            CAPTION_MODEL_ID,
            torch_dtype=torch.float32,
        ).to(DEVICE)
        _caption_model.eval()
    return _caption_processor, _caption_model


class DrawRequest(BaseModel):
    prompt: str
    width: int = Field(default=232, ge=64, le=1024)
    height: int = Field(default=216, ge=64, le=1024)
    steps: int = Field(default=4, ge=4, le=12)


class GuessRequest(BaseModel):
    image_base64: str | None = None
    paths: list[dict[str, Any]] | None = None
    strokes: list[dict[str, Any]] | None = None
    hints: list[str] = Field(default_factory=list)
    width: int = 232
    height: int = 216


def render_strokes_to_image(
    paths: list[dict[str, Any]] | None,
    strokes: list[dict[str, Any]] | None,
    width: int = 232,
    height: int = 216,
) -> Image.Image:
    canvas = np.full((height, width, 3), 255, dtype=np.uint8)

    if paths:
        for path in paths:
            pts = path.get("points") or []
            if len(pts) < 2:
                continue
            color_idx = int(path.get("color", 0)) % 7
            color = tuple(int(v) for v in PALETTE_RGB[color_idx])
            thickness = 3 if path.get("radius") == 3 else 2
            arr = np.array([[int(p[0]), int(p[1])] for p in pts], dtype=np.int32).reshape(-1, 1, 2)
            cv2.polylines(canvas, [arr], isClosed=False, color=color, thickness=thickness)
        return Image.fromarray(canvas, mode="RGB")

    if strokes:
        for stroke in strokes:
            flat = stroke.get("p") or []
            if len(flat) < 4:
                continue
            color_idx = int(stroke.get("c", 0)) % 7
            color = tuple(int(v) for v in PALETTE_RGB[color_idx])
            thickness = 3 if (stroke.get("s") or 1) >= 2 else 2
            pts = []
            for i in range(0, len(flat) - 1, 2):
                x = int(max(0, min(width - 1, round(float(flat[i]) * width))))
                y = int(max(0, min(height - 1, round(float(flat[i + 1]) * height))))
                pts.append([x, y])
            if len(pts) >= 2:
                arr = np.array(pts, dtype=np.int32).reshape(-1, 1, 2)
                cv2.polylines(canvas, [arr], isClosed=False, color=color, thickness=thickness)

    return Image.fromarray(canvas, mode="RGB")


def decode_guess_image(req: GuessRequest) -> Image.Image:
    if req.image_base64:
        raw = req.image_base64.split(",", 1)[-1]
        data = base64.b64decode(raw)
        return Image.open(io.BytesIO(data)).convert("RGB")
    return render_strokes_to_image(req.paths, req.strokes, req.width, req.height)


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
    edges = cv2.adaptiveThreshold(blur, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY_INV, 11, 6)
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


def fresh_euler_scheduler(base_scheduler: EulerDiscreteScheduler) -> EulerDiscreteScheduler:
    return EulerDiscreteScheduler.from_config(base_scheduler.config)


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/guess")
def guess(req: GuessRequest):
    img = decode_guess_image(req)
    processor, model = get_captioner()
    if processor is None or model is None:
        return {"guess": "", "confidence": 0.0, "status": "disabled"}

    with CAPTION_LOCK:
        inputs = processor(images=img, text="a drawing of", return_tensors="pt").to(DEVICE)
        with torch.no_grad():
            out_ids = model.generate(**inputs, max_new_tokens=20)
        caption = processor.decode(out_ids[0], skip_special_tokens=True).strip()

    print(f"[guess] caption={caption!r}", flush=True)
    return {"guess": caption, "confidence": 0.6, "status": "ok"}


@app.post("/draw")
def draw(req: DrawRequest):
    steps = max(4, req.steps)
    prompt = (
        f"clean recognizable colored ink illustration of {req.prompt}, "
        "bold outlines, flat colors, centered subject, plain white background, no text"
    )
    with PIPE_LOCK:
        pipe.scheduler = fresh_euler_scheduler(pipe.scheduler)
        image = pipe(
            prompt=prompt,
            num_inference_steps=steps,
            guidance_scale=0.0,
            width=512,
            height=512,
        ).images[0]
    return {"paths": image_to_gartic_paths(image, req.width, req.height)}


if __name__ == "__main__":
    host = os.getenv("HOST", "0.0.0.0")
    port = int(os.getenv("PORT", "7865"))
    uvicorn.run(app, host=host, port=port)
