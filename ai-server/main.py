import os
import cv2
import numpy as np
import torch
from diffusers import AutoPipelineForText2Image
from fastapi import FastAPI
from pydantic import BaseModel
import uvicorn

app = FastAPI()

print("Loading stabilityai/sd-turbo on CPU...")
pipe = AutoPipelineForText2Image.from_pretrained(
    "stabilityai/sd-turbo",
    torch_dtype=torch.float32,
).to("cpu")
pipe.set_progress_bar_config(disable=True)
print("SD-Turbo ready on http://0.0.0.0:7865")

# Matches gartic.Theme.PALETTE_RGBA indices 0..7 (index 7 is near-white, excluded from stroke picks)
PALETTE_RGB = np.array(
    [
        [44, 34, 73],     # 0: INK (dark)
        [255, 72, 138],   # 1: PINK
        [255, 146, 62],   # 2: ORANGE
        [255, 206, 72],   # 3: YELLOW
        [46, 213, 152],   # 4: MINT
        [66, 152, 237],   # 5: BLUE
        [163, 91, 224],   # 6: PURPLE
        [250, 250, 255],  # 7: WHITE (do not use for strokes)
    ],
    dtype=np.float32,
)
INK_PALETTE_RGB = PALETTE_RGB[:7]


class DrawRequest(BaseModel):
    prompt: str
    width: int = 232
    height: int = 216
    steps: int = 2


def nearest_palette_index(rgb: np.ndarray) -> int:
    # Near-white or low-chroma dark pixels -> INK (0)
    if float(rgb.mean()) > 235.0:
        return 0

    max_c = float(rgb.max())
    min_c = float(rgb.min())
    chroma = max_c - min_c
    if max_c < 95.0 and chroma < 28.0:
        return 0

    # Match against indices 1..6 (colored ink) first, then 0 (INK); never return 7 (WHITE)
    colored_dists = np.sum((INK_PALETTE_RGB[1:] - rgb) ** 2, axis=1)
    best_colored_idx = int(np.argmin(colored_dists)) + 1
    best_colored_dist = float(colored_dists[best_colored_idx - 1])

    ink_dist = float(np.sum((INK_PALETTE_RGB[0] - rgb) ** 2))
    if chroma < 24.0 and ink_dist < best_colored_dist * 1.15:
        return 0
    return best_colored_idx


def sample_contour_color(
    rgb_small: np.ndarray,
    contour: np.ndarray,
    out_w: int,
    out_h: int,
) -> int:
    mask = np.zeros((out_h, out_w), dtype=np.uint8)
    cv2.drawContours(mask, [contour], -1, 255, thickness=3)
    pixels = rgb_small[mask == 255].astype(np.float32)
    if len(pixels) == 0:
        return 0

    luma = pixels.mean(axis=1)
    ink_pixels = pixels[luma < 225.0]
    sample_pool = ink_pixels if len(ink_pixels) > 0 else pixels

    max_c = sample_pool.max(axis=1)
    min_c = sample_pool.min(axis=1)
    vivid = sample_pool[(max_c - min_c) >= 35.0]
    if len(vivid) >= max(3, len(sample_pool) // 4):
        sample = np.median(vivid, axis=0)
    else:
        sample = np.median(sample_pool, axis=0)

    return nearest_palette_index(sample)


def image_to_gartic_paths(
    pil_img,
    out_w: int = 232,
    out_h: int = 216,
    max_paths: int = 40,
    max_pts: int = 28,
):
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

    kernel = np.ones((2, 2), np.uint8)
    combined = cv2.morphologyEx(combined, cv2.MORPH_OPEN, kernel)

    contours, _ = cv2.findContours(combined, cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE)
    contours = sorted(contours, key=lambda c: cv2.arcLength(c, False), reverse=True)

    paths = []
    for c in contours:
        if len(paths) >= max_paths:
            break
        peri = cv2.arcLength(c, False)
        if peri < 16:
            continue

        color_idx = sample_contour_color(rgb_small, c, out_w, out_h)
        approx = cv2.approxPolyDP(c, epsilon=2.0, closed=False)
        pts = [[int(p[0][0]), int(p[0][1])] for p in approx[:max_pts]]
        if len(pts) >= 2:
            radius = 3 if color_idx == 0 else 2
            paths.append({"color": color_idx, "radius": radius, "points": pts})

    return paths


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/draw")
def draw(req: DrawRequest):
    doodle_prompt = (
        f"simple sloppy colorful marker doodle drawing of {req.prompt}, "
        "minimalist stick-figure style sketch, thick colored ink lines, "
        "pure white background, no shading, no gradients, flat simple colors, centered"
    )
    image = pipe(
        prompt=doodle_prompt,
        num_inference_steps=req.steps,
        guidance_scale=0.0,
        width=512,
        height=512,
    ).images[0]

    paths = image_to_gartic_paths(image, req.width, req.height)
    return {"paths": paths}


if __name__ == "__main__":
    host = os.getenv("HOST", "0.0.0.0")
    port = int(os.getenv("PORT", "7865"))
    uvicorn.run(app, host=host, port=port)
