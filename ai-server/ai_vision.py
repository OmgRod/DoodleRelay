"""Small MobileCLIP vision model for naming separate objects in doodles.

Runs ONNX Runtime on CPU. Model files are baked into the Docker image (about
55 MB total). If the files are missing, the model is simply unavailable and
callers fall back to matching whole training doodles.
"""

import os
import threading
from pathlib import Path

import numpy as np

MODEL_DIR = Path(os.getenv("VISION_MODEL_DIR", "/app/models/clip_vit_b32"))
IMAGE_SIZE = 224
MAX_TOKENS = 77
MEAN = np.array([0.48145466, 0.4578275, 0.40821073], dtype=np.float32)
STD = np.array([0.26862954, 0.26130258, 0.27577711], dtype=np.float32)

_LOCK = threading.Lock()
_STATE = {"loaded": False, "error": None, "loading": False}
_TEXT_CACHE = {}


def _files():
    return (
        MODEL_DIR / "vision_model.onnx",
        MODEL_DIR / "text_model.onnx",
        MODEL_DIR / "tokenizer.json",
    )


def available():
    """True when the model is loaded, or can be loaded from disk."""
    if _STATE.get("loaded"):
        return True
    return all(path.exists() for path in _files())


def _run_text(session, tokenizer, text):
    encoded = tokenizer.encode(text)
    ids = np.array([encoded.ids], dtype=np.int64)
    mask = np.array([encoded.attention_mask], dtype=np.int64)
    feeds = {}
    for item in session.get_inputs():
        if item.name == "input_ids":
            feeds[item.name] = ids
        elif item.name == "attention_mask":
            feeds[item.name] = mask
    outputs = session.run(None, feeds)
    names = [out.name for out in session.get_outputs()]
    values = dict(zip(names, outputs))
    for key in ("text_embeds", "pooler_output", "last_hidden_state", "sentence_embedding"):
        if key in values:
            arr = values[key]
            if arr.ndim == 3:
                arr = arr[:, 0, :]
            return arr[0]
    return outputs[0].reshape(-1)


def _run_image(session, pixels):
    feeds = {}
    for item in session.get_inputs():
        if item.name in ("pixel_values", "image", "input"):
            feeds[item.name] = pixels
    outputs = session.run(None, feeds)
    names = [out.name for out in session.get_outputs()]
    values = dict(zip(names, outputs))
    for key in ("image_embeds", "pooler_output", "last_hidden_state", "sentence_embedding"):
        if key in values:
            arr = values[key]
            if arr.ndim == 3:
                arr = arr[:, 0, :]
            return arr[0]
    return outputs[0].reshape(-1)


def _normalize(vec):
    arr = np.asarray(vec, dtype=np.float32)
    norm = float(np.linalg.norm(arr))
    return arr / norm if norm > 0 else arr


def _load():
    if _STATE.get("loaded"):
        return True
    if _STATE.get("error"):
        return False
    with _LOCK:
        if _STATE.get("loaded"):
            return True
        if _STATE.get("error"):
            return False
        try:
            vision_path, text_path, tokenizer_path = _files()
            if not (vision_path.exists() and text_path.exists() and tokenizer_path.exists()):
                raise FileNotFoundError(f"vision model files are missing in {MODEL_DIR}")
            import onnxruntime as ort
            from tokenizers import Tokenizer

            options = ort.SessionOptions()
            options.intra_op_num_threads = max(1, min(4, os.cpu_count() or 1))
            options.inter_op_num_threads = 1
            options.log_severity_level = 3
            vision = ort.InferenceSession(str(vision_path), sess_options=options, providers=["CPUExecutionProvider"])
            text = ort.InferenceSession(str(text_path), sess_options=options, providers=["CPUExecutionProvider"])
            tokenizer = Tokenizer.from_file(str(tokenizer_path))
            tokenizer.enable_truncation(max_length=MAX_TOKENS)
            eos = tokenizer.token_to_id("<|endoftext|>")
            if eos is None:
                eos = 49407
            tokenizer.enable_padding(length=MAX_TOKENS, pad_id=eos)
            _STATE.update({"loaded": True, "vision": vision, "text": text, "tokenizer": tokenizer})
        except Exception as exc:
            _STATE["error"] = str(exc)
            return False
    return True


def warm():
    """Load the model in a background thread so the first drawing is not slow."""
    if _STATE.get("loaded") or _STATE.get("loading") or _STATE.get("error"):
        return
    if not all(path.exists() for path in _files()):
        return

    def run():
        _STATE["loading"] = True
        try:
            _load()
        finally:
            _STATE["loading"] = False

    threading.Thread(target=run, name="vision-warm", daemon=True).start()


def status():
    return {
        "available": bool(_STATE.get("loaded")),
        "model": "clip-vit-base-patch32",
        "error": _STATE.get("error"),
    }


def _text_embeddings(labels):
    labels = tuple(labels)
    if labels in _TEXT_CACHE:
        return _TEXT_CACHE[labels]
    if not _load():
        return None
    session = _STATE["text"]
    tokenizer = _STATE["tokenizer"]
    vecs = []
    for label in labels:
        prompt = f"a black and white drawing of a {label}"
        vec = _run_text(session, tokenizer, prompt)
        vecs.append(_normalize(vec))
    matrix = np.stack(vecs).astype(np.float32)
    if len(_TEXT_CACHE) > 64:
        _TEXT_CACHE.clear()
    _TEXT_CACHE[labels] = matrix
    return matrix


def embed_image(image_rgb):
    """Embed one RGB image (H, W, 3 uint8) as a normalized vector."""
    if not _load():
        return None
    session = _STATE["vision"]
    arr = np.asarray(image_rgb, dtype=np.float32)
    if arr.ndim == 2:
        arr = np.stack([arr, arr, arr], axis=-1)
    if arr.shape[0] != IMAGE_SIZE or arr.shape[1] != IMAGE_SIZE:
        import cv2

        arr = cv2.resize(arr, (IMAGE_SIZE, IMAGE_SIZE), interpolation=cv2.INTER_AREA)
    arr = (arr / 255.0 - MEAN) / STD
    pixels = arr.transpose(2, 0, 1)[None, ...].astype(np.float32)
    return _normalize(_run_image(session, pixels))


def classify_images(images_rgb, labels):
    """Name each image with the closest label. Returns [(label, score), ...] or None."""
    if not images_rgb or not labels:
        return None
    if not _load():
        return None
    text_matrix = _text_embeddings(labels)
    if text_matrix is None:
        return None
    results = []
    for image in images_rgb:
        vec = embed_image(image)
        if vec is None:
            results.append((labels[0], 0.0))
            continue
        sims = text_matrix @ vec
        best = int(np.argmax(sims))
        results.append((str(labels[best]), float(sims[best])))
    return results
