import asyncio
import base64
import io
import json
import os
import random
import re
import threading
from collections import Counter, defaultdict
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from fastapi import FastAPI
from PIL import Image
from pydantic import BaseModel, Field
import uvicorn

from prompt_bank import normalize_prompt, random_suggestion
from guess_features import feature_for_image
import ai_doodle_engine
import ai_trainer
import ai_vision

RETRAIN_INTERVAL_SECONDS = max(60, int(os.getenv("RETRAIN_INTERVAL_SECONDS", "604800")))
TRAIN_LOCK = threading.Lock()


def _run_train(retries=1, delay=0.0, wait=False, logger=print):
    """Train from the database, one run at a time. Returns ok/busy/stats."""
    if not TRAIN_LOCK.acquire(blocking=wait):
        return {"ok": False, "busy": True, "error": "Training is already running."}
    try:
        ok = ai_trainer.train_from_db(retries, delay, logger)
        result = {"ok": bool(ok), "stats": ai_trainer.stats()}
        if not ok:
            result["error"] = "Training failed. Check the AI server logs."
        return result
    finally:
        TRAIN_LOCK.release()


async def _weekly_retrain_loop():
    while True:
        await asyncio.sleep(RETRAIN_INTERVAL_SECONDS)
        await asyncio.to_thread(_run_train, 1, 0.0, True, print)


@asynccontextmanager
async def lifespan(_app):
    # Load the small vision model in the background while training runs.
    ai_vision.warm()
    # Wait for Postgres and train from public + admin-training doodles before the server is healthy.
    retries = int(os.getenv("STARTUP_TRAIN_RETRIES", "30"))
    delay = float(os.getenv("STARTUP_TRAIN_DELAY", "2"))
    await asyncio.to_thread(_run_train, retries, delay, True, print)
    task = asyncio.create_task(_weekly_retrain_loop())
    try:
        yield
    finally:
        task.cancel()


app = FastAPI(lifespan=lifespan)

# Cache paths (matches build_doodle_cache.py and pack_doodle_cache.py)
CACHE_DIR = Path(os.getenv("CACHE_DIR", "./doodle_cache"))
MANIFEST_PATH = CACHE_DIR / "manifest.json"
BUCKETS_DIR = CACHE_DIR / "buckets"
ITEMS_DIR = CACHE_DIR / "items"
GUESS_INDEX_PATH = CACHE_DIR / "guess_index.npz"

# Optional in-memory caches for hot buckets/items so disk I/O stays minimal.
ITEM_CACHE_SIZE = max(0, int(os.getenv("ITEM_CACHE_SIZE", "256")))
BUCKET_CACHE_SIZE = max(0, int(os.getenv("BUCKET_CACHE_SIZE", "8")))

MANIFEST_LOCK = threading.Lock()
ITEM_CACHE_LOCK = threading.Lock()

# Matches Theme.PALETTE_RGBA indices 0..7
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
PALETTE_NAMES = ["ink", "pink", "orange", "yellow", "mint", "blue", "purple", "white"]

STOPWORDS = {
    "a", "an", "the", "in", "on", "at", "with", "of", "for", "to", "and",
    "or", "who", "is", "are", "was", "very", "while", "from", "like", "its",
}


def tokenize_prompt(prompt: str) -> set[str]:
    words = re.findall(r"[a-z0-9]+", (prompt or "").lower())
    return {w for w in words if w not in STOPWORDS and len(w) > 1}


def build_token_index(manifest: dict[str, str]) -> dict[str, list[str]]:
    index: dict[str, list[str]] = defaultdict(list)
    for key in manifest:
        for tok in tokenize_prompt(key):
            index[tok].append(key)
    return dict(index)


def load_cache_manifest() -> dict[str, str]:
    if not MANIFEST_PATH.exists():
        return {}
    try:
        data = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


CACHE_MANIFEST: dict[str, str] = load_cache_manifest()
TOKEN_INDEX: dict[str, list[str]] = build_token_index(CACHE_MANIFEST)
_ITEM_CACHE: dict[str, list[dict[str, Any]]] = {}
_BUCKET_CACHE: dict[str, dict[str, dict[str, Any]]] = {}


def reload_cache_manifest() -> dict[str, str]:
    global CACHE_MANIFEST, TOKEN_INDEX
    with MANIFEST_LOCK:
        CACHE_MANIFEST = load_cache_manifest()
        TOKEN_INDEX = build_token_index(CACHE_MANIFEST)
    with ITEM_CACHE_LOCK:
        _ITEM_CACHE.clear()
        _BUCKET_CACHE.clear()
    return CACHE_MANIFEST


def _load_bucket(bucket_name: str) -> dict[str, dict[str, Any]]:
    if BUCKET_CACHE_SIZE > 0:
        with ITEM_CACHE_LOCK:
            cached = _BUCKET_CACHE.get(bucket_name)
            if cached is not None:
                return cached

    bucket_file = BUCKETS_DIR / f"{bucket_name}.json"
    if not bucket_file.exists():
        return {}
    try:
        data = json.loads(bucket_file.read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            return {}
    except Exception:
        return {}

    if BUCKET_CACHE_SIZE > 0:
        with ITEM_CACHE_LOCK:
            if len(_BUCKET_CACHE) >= BUCKET_CACHE_SIZE:
                _BUCKET_CACHE.pop(next(iter(_BUCKET_CACHE)))
            _BUCKET_CACHE[bucket_name] = data
    return data


def _read_item_paths(item_id: str) -> list[dict[str, Any]] | None:
    if ITEM_CACHE_SIZE > 0:
        with ITEM_CACHE_LOCK:
            cached = _ITEM_CACHE.get(item_id)
            if cached is not None:
                return cached

    item_file = ITEMS_DIR / f"{item_id}.json"
    if not item_file.exists():
        return None
    try:
        data = json.loads(item_file.read_text(encoding="utf-8"))
        paths = data.get("paths")
        if not isinstance(paths, list):
            return None
    except Exception:
        return None

    if ITEM_CACHE_SIZE > 0:
        with ITEM_CACHE_LOCK:
            if len(_ITEM_CACHE) >= ITEM_CACHE_SIZE:
                _ITEM_CACHE.pop(next(iter(_ITEM_CACHE)))
            _ITEM_CACHE[item_id] = paths
    return paths


def _lookup_by_key_and_target(key: str, target: str) -> list[dict[str, Any]] | None:
    # Packed bucketed manifest stores the bucket name (e.g. "cat" or "_other").
    bucket_data = _load_bucket(target)
    if bucket_data:
        record = bucket_data.get(key)
        if isinstance(record, dict) and isinstance(record.get("paths"), list):
            return record["paths"]

    # Legacy per-file manifest stores the item ID under doodle_cache/items/<id>.json.
    return _read_item_paths(target)


def lookup_cached_paths(prompt: str) -> list[dict[str, Any]] | None:
    key = normalize_prompt(prompt)
    with MANIFEST_LOCK:
        target = CACHE_MANIFEST.get(key)
    if not target:
        return None
    return _lookup_by_key_and_target(key, target)


def lookup_similar_cached_paths(prompt: str) -> tuple[list[dict[str, Any]] | None, str | None]:
    """Fast inverted-index token-overlap lookup for custom user prompts."""
    query_tokens = tokenize_prompt(prompt)
    if not query_tokens:
        return None, None

    with MANIFEST_LOCK:
        scores: dict[str, int] = defaultdict(int)
        for tok in query_tokens:
            for key in TOKEN_INDEX.get(tok, ()):
                scores[key] += 1
        if not scores:
            return None, None
        best_score = max(scores.values())
        best_keys = [k for k, s in scores.items() if s == best_score]
        chosen_key = random.choice(best_keys)
        target = CACHE_MANIFEST.get(chosen_key)

    if not target:
        return None, None
    paths = _lookup_by_key_and_target(chosen_key, target)
    if paths is None:
        return None, None
    return paths, chosen_key


def lookup_random_cached_paths(exclude_prompt: str | None = None, style: str = "any") -> tuple[list[dict[str, Any]] | None, str | None]:
    """Fallback to any cached doodle so /draw never has to return an empty canvas."""
    with MANIFEST_LOCK:
        keys = list(CACHE_MANIFEST.keys())
    if not keys:
        return None, None

    exclude_key = normalize_prompt(exclude_prompt or "")
    candidates = [k for k in keys if k != exclude_key] or keys
    random.shuffle(candidates)

    if style in ("lazy", "tryhard"):
        best_paths = None
        best_key = None
        best_count = None
        checked = 0
        for key in candidates:
            if checked >= 18:
                break
            with MANIFEST_LOCK:
                target = CACHE_MANIFEST.get(key)
            if not target:
                continue
            paths = _lookup_by_key_and_target(key, target)
            if not paths:
                continue
            checked += 1
            count = stroke_count(paths)
            if best_paths is None:
                best_paths, best_key, best_count = paths, key, count
            elif (style == "lazy" and count < best_count) or (style == "tryhard" and count > best_count):
                best_paths, best_key, best_count = paths, key, count
        if best_paths:
            return best_paths, best_key

    for key in candidates[:16]:
        with MANIFEST_LOCK:
            target = CACHE_MANIFEST.get(key)
        if not target:
            continue
        paths = _lookup_by_key_and_target(key, target)
        if paths:
            return paths, key
    return None, None


class DrawRequest(BaseModel):
    prompt: str
    width: int = Field(default=232, ge=64, le=1024)
    height: int = Field(default=216, ge=64, le=1024)
    steps: int = Field(default=4, ge=1, le=12)
    style: str = "any"


def stroke_count(paths: list[dict[str, Any]] | None) -> int:
    total = 0
    for path in paths or []:
        pts = path.get("points") or []
        total += len(pts)
    return total


def lookup_cached_paths_by_style(prompt: str, style: str) -> list[dict[str, Any]] | None:
    """Pick a cached drawing for a prompt; lazy bots get simple ones, tryhards get complex ones."""
    exact = lookup_cached_paths(prompt)
    if style not in ("lazy", "tryhard"):
        return exact
    query_tokens = tokenize_prompt(prompt)
    candidate_keys: list[str] = []
    with MANIFEST_LOCK:
        if query_tokens:
            scores: dict[str, int] = defaultdict(int)
            for tok in query_tokens:
                for key in TOKEN_INDEX.get(tok, ()):
                    scores[key] += 1
            ranked = sorted(scores.items(), key=lambda item: -item[1])[:14]
            candidate_keys = [k for k, _ in ranked]
        all_keys = list(CACHE_MANIFEST.keys())
    exact_key = normalize_prompt(prompt)
    if exact_key and exact_key not in candidate_keys:
        candidate_keys.insert(0, exact_key)
    random.shuffle(all_keys)
    for extra in all_keys[:14]:
        if extra not in candidate_keys:
            candidate_keys.append(extra)
    best_paths = None
    best_count = None
    for key in candidate_keys[:24]:
        with MANIFEST_LOCK:
            target = CACHE_MANIFEST.get(key)
        if not target:
            continue
        paths = _lookup_by_key_and_target(key, target)
        if not paths:
            continue
        count = stroke_count(paths)
        if best_paths is None:
            best_paths, best_count = paths, count
            continue
        if style == "lazy" and count < best_count:
            best_paths, best_count = paths, count
        elif style == "tryhard" and count > best_count:
            best_paths, best_count = paths, count
        if exact is not None and key == exact_key and style == "lazy" and count <= 120:
            break
    return best_paths if best_paths is not None else exact


class GuessRequest(BaseModel):
    image_base64: str | None = None
    paths: list[dict[str, Any]] | None = None
    strokes: list[dict[str, Any]] | None = None
    hints: list[str] = Field(default_factory=list)
    width: int = 232
    height: int = 216


def _path_rgb(item: dict[str, Any]) -> tuple[int, int, int]:
    raw_hex = item.get("hex")
    if isinstance(raw_hex, str) and re.match(r"^#[0-9a-fA-F]{6}$", raw_hex.strip()):
        value = raw_hex.strip()
        return (int(value[1:3], 16), int(value[3:5], 16), int(value[5:7], 16))
    color_idx = int(item.get("color", item.get("c", 0))) % len(PALETTE_RGB)
    return tuple(int(v) for v in PALETTE_RGB[color_idx])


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
            color = _path_rgb(path)
            thickness = 3 if path.get("radius") == 3 else 2
            arr = np.array([[int(p[0]), int(p[1])] for p in pts], dtype=np.int32).reshape(-1, 1, 2)
            cv2.polylines(canvas, [arr], isClosed=False, color=color, thickness=thickness)
        return Image.fromarray(canvas, mode="RGB")

    if strokes:
        for stroke in strokes:
            flat = stroke.get("p") or []
            if len(flat) < 4:
                continue
            color = _path_rgb(stroke)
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


_GUESS_INDEX_LOCK = threading.Lock()
_GUESS_INDEX: dict[str, Any] | None = None


def _load_guess_index() -> dict[str, Any] | None:
    global _GUESS_INDEX
    if _GUESS_INDEX is not None:
        return _GUESS_INDEX or None
    with _GUESS_INDEX_LOCK:
        if _GUESS_INDEX is not None:
            return _GUESS_INDEX or None
        if not GUESS_INDEX_PATH.exists():
            _GUESS_INDEX = {}
            return None
        try:
            data = np.load(GUESS_INDEX_PATH, allow_pickle=False)
            keys = data["keys"]
            features = data["features"].astype(np.float32)
        except Exception:
            _GUESS_INDEX = {}
            return None
        _GUESS_INDEX = {"keys": keys, "features": features}
    return _GUESS_INDEX


def _prompt_for_key(key: str) -> str | None:
    with MANIFEST_LOCK:
        target = CACHE_MANIFEST.get(key)
    if not target:
        return None
    bucket_data = _load_bucket(target)
    record = bucket_data.get(key) if bucket_data else None
    if isinstance(record, dict):
        prompt = record.get("prompt")
        if isinstance(prompt, str) and prompt.strip():
            return prompt.strip()
    return key


def _similar_cached_prompt(img: Image.Image, hints: list[str]) -> tuple[str | None, float]:
    index = _load_guess_index()
    if not index:
        return None, 0.0
    query = feature_for_image(img)
    if not np.any(query):
        return None, 0.0

    features = index["features"]
    scores = features @ query

    hint_tokens = set()
    for hint in hints:
        hint_tokens |= tokenize_prompt(hint)
    if hint_tokens:
        keys = index["keys"]
        boost = np.zeros(len(scores), dtype=np.float32)
        for i, key in enumerate(keys):
            overlap = len(hint_tokens & tokenize_prompt(str(key)))
            if overlap:
                boost[i] = 0.12 * min(1.0, overlap / len(hint_tokens))
        scores = scores + boost

    top_n = min(5, len(scores))
    top_idx = np.argpartition(-scores, top_n - 1)[:top_n]
    top_idx = top_idx[np.argsort(-scores[top_idx])]
    best = float(scores[top_idx[0]])
    # Slight variety: pick among near-equal best matches.
    close_idx = [int(i) for i in top_idx if float(scores[i]) >= best - 0.01]
    chosen = random.choice(close_idx) if close_idx else int(top_idx[0])
    key = str(index["keys"][chosen])
    prompt = _prompt_for_key(key)
    if not prompt:
        return None, 0.0
    return prompt, max(0.0, min(1.0, float(scores[chosen])))


def guess_from_strokes_and_image(req: GuessRequest, img: Image.Image) -> tuple[str, float]:
    """Local guesser: match the drawing to the most similar cached doodle image."""
    clean_hints = [h.strip() for h in (req.hints or []) if isinstance(h, str) and h.strip()]

    small = np.asarray(img.resize((64, 64), Image.Resampling.BILINEAR), dtype=np.float32)
    gray = cv2.cvtColor(small.astype(np.uint8), cv2.COLOR_RGB2GRAY)
    ink_mask = gray < 220
    coverage = float(ink_mask.mean())

    if coverage < 0.002:
        return ("blank canvas", 0.1)

    matched, score = _similar_cached_prompt(img, clean_hints)
    if matched:
        return (matched, round(score, 3))

    trained_match, trained_score = ai_trainer.guess_from_image(img, clean_hints)
    if trained_match:
        return (trained_match, round(trained_score, 3))

    # Fallback when the similarity index is missing: hints, then rough shape.
    non_white = small[small.mean(axis=2) < 240.0]
    color_name = ""
    if len(non_white) > 0:
        dists = np.sum((PALETTE_RGB[:7, None, :] - non_white[None, :, :]) ** 2, axis=2)
        nearest = np.argmin(dists, axis=0)
        top_idx, _ = Counter(int(i) for i in nearest).most_common(1)[0]
        if top_idx not in (0, 7):
            color_name = PALETTE_NAMES[top_idx]

    if clean_hints:
        if color_name:
            colored_hints = [h for h in clean_hints if color_name in h.lower()]
            if colored_hints:
                return (random.choice(colored_hints), 0.35)
        return (random.choice(clean_hints), 0.25)

    ys, xs = np.where(ink_mask)
    w = max(1, int(xs.max() - xs.min()))
    h = max(1, int(ys.max() - ys.min()))
    ratio = w / h

    if ratio > 1.65:
        shape = "long object"
    elif ratio < 0.6:
        shape = "tall tower"
    elif coverage > 0.28:
        shape = "big scribble"
    else:
        shape = "sketch"

    return (f"{color_name} {shape}".strip(), 0.15)


@app.get("/health")
def health():
    return {
        "status": "ok",
        "mode": "zero_ai_cache",
        "ai_enabled": False,
        "cached_entries": len(CACHE_MANIFEST),
        "indexed_tokens": len(TOKEN_INDEX),
        "model": ai_trainer.stats(),
        "vision": ai_vision.status(),
    }


@app.get("/cache/stats")
def cache_stats():
    with ITEM_CACHE_LOCK:
        mem_items = len(_ITEM_CACHE)
        mem_buckets = len(_BUCKET_CACHE)
    return {
        "cache_dir": str(CACHE_DIR),
        "manifest_exists": MANIFEST_PATH.exists(),
        "buckets_dir_exists": BUCKETS_DIR.exists(),
        "entries": len(CACHE_MANIFEST),
        "indexed_tokens": len(TOKEN_INDEX),
        "memory_cached_items": mem_items,
        "memory_cached_buckets": mem_buckets,
    }


@app.post("/cache/reload")
def cache_reload():
    global _GUESS_INDEX
    manifest = reload_cache_manifest()
    with _GUESS_INDEX_LOCK:
        _GUESS_INDEX = None
    return {"ok": True, "entries": len(manifest), "indexed_tokens": len(TOKEN_INDEX)}


@app.post("/retrain")
async def retrain():
    """Rebuild the model from current DB doodles without restarting the server."""
    return await asyncio.to_thread(_run_train, 1, 0.0, False, print)


@app.get("/prompt")
def generate_prompt_endpoint(exclude: str | None = None):
    return {"prompt": ai_trainer.generate_prompt(exclude=exclude)}


@app.get("/cache/random")
def cache_random(exclude: str | None = None):
    prompt = ai_trainer.generate_prompt(exclude=exclude)
    return {"prompt": prompt}


@app.post("/guess")
def guess(req: GuessRequest):
    img = decode_guess_image(req)
    text, conf = guess_from_strokes_and_image(req, img)
    return {"guess": text, "confidence": conf, "status": "ok"}


@app.get("/cache/random-doodle")
def cache_random_doodle(style: str = "any", exclude: str | None = None):
    prompt, plan = ai_trainer.generate_drawable_prompt(exclude=exclude, style=style)
    paths = ai_doodle_engine.draw_prompt(prompt, style=style, plan=plan)
    return {
        "prompt": prompt,
        "paths": paths,
        "width": 232,
        "height": 216,
        "strokeCount": stroke_count(paths),
        "style": style,
        "source": plan.get("source", "procedural"),
        "mode": plan.get("mode", "procedural"),
    }


@app.post("/draw")
def draw(req: DrawRequest):
    style = (req.style or "any").lower()
    # Use the neural model trained on public player doodles to find real sketches
    # that mean the same thing, and compose them. Procedural drawing is fallback.
    plan = ai_trainer.plan_drawing(req.prompt, style=style)
    paths = ai_doodle_engine.draw_prompt(req.prompt, style=style, plan=plan)
    return {
        "paths": paths,
        "source": plan.get("source", "procedural"),
        "mode": plan.get("mode", "procedural"),
        "width": 232,
        "height": 216,
    }


def _draw_cat():
    """Draw a simple cat shape as procedural fallback, in cached-path format."""
    import math
    paths = []
    head = []
    for i in range(21):
        a = i * 3.14159 * 2 / 20
        head.append([round(116 + 60 * math.cos(a), 1), round(96 + 55 * math.sin(a), 1)])
    paths.append({"color": 0, "radius": 3, "points": head})
    paths.append({"color": 0, "radius": 2, "points": [[104, 96], [128, 96]]})
    paths.append({"color": 6, "radius": 2, "points": [[100, 88], [104, 88]]})
    paths.append({"color": 6, "radius": 2, "points": [[128, 88], [132, 88]]})
    paths.append({"color": 0, "radius": 2, "points": [[116, 104], [116, 114]]})
    paths.append({"color": 0, "radius": 2, "points": [[106, 116], [116, 124], [126, 116]]})
    return paths


def _procedural_draw(prompt: str) -> list[dict[str, Any]]:
    """Generate procedural paths when no cache hit is available."""
    return _draw_cat()


if __name__ == "__main__":
    host = os.getenv("HOST", "0.0.0.0")
    port = int(os.getenv("PORT", "7865"))
    uvicorn.run(app, host=host, port=port)
