"""Tiny pure-NumPy neural network trained on public player doodles.

It is a small two-tower contrastive model:

  prompt text  --(hashed token/char-gram features)--> MLP --> 64-d meaning vector
  doodle image --(24x24 ink raster)-----------------> MLP --> 64-d sketch vector

Both towers are trained together with an InfoNCE loss so a prompt lands close
to the doodles real players drew for it. The drawing code uses these learned
vectors to work out which real player sketches best show the concepts in a
prompt. No PyTorch/TensorFlow needed: just numpy + pillow.
"""

import math
import re
import time
import zlib
from datetime import datetime, timezone

import numpy as np

TEXT_DIM = 256
IMG_SIZE = 24
IMG_DIM = IMG_SIZE * IMG_SIZE * 3
HIDDEN = 128
LATENT = 64
TEMPERATURE = 0.12
LABEL_SMOOTHING = 0.05
MIN_TRAIN_PAIRS = 50

STOPWORDS = {
    "a", "an", "the", "in", "on", "at", "with", "of", "for", "to", "and",
    "or", "who", "is", "are", "was", "very", "while", "from", "like", "its",
    # generic relation/action words: they say nothing about the subject
    "wearing", "wear", "wears", "holding", "holds", "hold", "carrying", "carries",
    "riding", "rides", "ride", "reading", "reads", "eating", "eats", "drinking",
    "drinks", "playing", "plays", "sitting", "sits", "standing", "stands",
    "looking", "looks", "under", "over", "inside", "onto",
    "among", "between", "beside", "behind", "above", "below", "near",
    "next", "into", "through", "across", "around", "towards", "toward",
}

PALETTE = np.array(
    [
        [44, 34, 73],     # 0: ink
        [255, 72, 138],   # 1: pink
        [255, 146, 62],   # 2: orange
        [255, 206, 72],   # 3: yellow
        [46, 213, 152],   # 4: mint
        [66, 152, 237],   # 5: blue
        [163, 91, 224],   # 6: purple
        [250, 250, 255],  # 7: white
    ],
    dtype=np.uint8,
)

WORD_RE = re.compile(r"[a-z0-9']+")


def content_tokens(text):
    words = WORD_RE.findall(str(text or "").lower())
    return [w for w in words if len(w) > 1 and w not in STOPWORDS]


def _hash_feature(piece):
    h = zlib.crc32(piece.encode("utf-8"))
    idx = h % TEXT_DIM
    sign = 1.0 if ((h >> 12) & 1) == 0 else -1.0
    return idx, sign


def text_features(text):
    """Signed feature hashing of words + character 3-grams (handles typos/plurals)."""
    vec = np.zeros(TEXT_DIM, dtype=np.float32)
    tokens = content_tokens(text)
    for tok in tokens:
        pieces = [(tok, 1.0)]
        padded = f"^{tok}$"
        if len(padded) >= 3:
            for i in range(len(padded) - 2):
                pieces.append((padded[i:i + 3], 0.35))
        for piece, weight in pieces:
            idx, sign = _hash_feature(piece)
            vec[idx] += sign * weight
    norm = float(np.linalg.norm(vec))
    if norm > 0:
        vec /= norm
    return vec


def render_image_features(paths):
    """Turn a doodle's strokes into a small normalized ink raster feature."""
    from PIL import Image, ImageDraw

    img = Image.new("RGB", (IMG_SIZE, IMG_SIZE), (255, 255, 255))
    draw = ImageDraw.Draw(img)
    for path in paths or []:
        pts = path.get("points") or []
        if len(pts) < 2:
            continue
        try:
            color_idx = int(path.get("color", 0)) % 8
        except Exception:
            color_idx = 0
        color = tuple(int(v) for v in PALETTE[color_idx])
        xy = []
        for pt in pts:
            if len(pt) < 2:
                continue
            x = float(pt[0]) / 232.0 * (IMG_SIZE - 1)
            y = float(pt[1]) / 216.0 * (IMG_SIZE - 1)
            xy.append((max(0.0, min(IMG_SIZE - 1.0, x)), max(0.0, min(IMG_SIZE - 1.0, y))))
        if len(xy) < 2:
            continue
        width = 2 if int(path.get("radius", 2) or 2) >= 3 else 1
        draw.line(xy, fill=color, width=width)
    arr = np.asarray(img, dtype=np.float32) / 255.0
    return (1.0 - arr).reshape(-1)


class _MLP:
    """Two-layer ReLU MLP with L2-normalized output and Adam updates."""

    def __init__(self, din, hidden, dout, rng):
        self.params = {
            "W1": (rng.standard_normal((din, hidden)) * math.sqrt(2.0 / din)).astype(np.float32),
            "b1": np.zeros(hidden, dtype=np.float32),
            "W2": (rng.standard_normal((hidden, dout)) * math.sqrt(2.0 / hidden)).astype(np.float32),
            "b2": np.zeros(dout, dtype=np.float32),
        }
        self.m = {k: np.zeros_like(v) for k, v in self.params.items()}
        self.v = {k: np.zeros_like(v) for k, v in self.params.items()}
        self.t = 0

    def forward(self, x, cache=False):
        w1, b1, w2, b2 = self.params["W1"], self.params["b1"], self.params["W2"], self.params["b2"]
        z1 = x @ w1 + b1
        a1 = np.maximum(z1, 0.0)
        out = a1 @ w2 + b2
        norm = np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-8)
        y = out / norm
        if cache:
            return y, (x, z1, a1, out, norm)
        return y

    def backward(self, dy, cache):
        x, z1, a1, out, norm = cache
        y = out / norm
        dot = np.sum(dy * y, axis=1, keepdims=True)
        dout = (dy - y * dot) / norm
        grads = {
            "W2": a1.T @ dout,
            "b2": np.sum(dout, axis=0),
        }
        da1 = dout @ self.params["W2"].T
        dz1 = da1 * (z1 > 0)
        grads["W1"] = x.T @ dz1
        grads["b1"] = np.sum(dz1, axis=0)
        return grads

    def step(self, grads, lr=0.003, weight_decay=1e-4):
        self.t += 1
        beta1, beta2, eps = 0.9, 0.999, 1e-8
        for key, grad in grads.items():
            if key.startswith("W"):
                grad = grad + weight_decay * self.params[key]
            max_abs = float(np.max(np.abs(grad))) if grad.size else 0.0
            if max_abs > 5.0:
                grad = grad * (5.0 / max_abs)
            self.m[key] = beta1 * self.m[key] + (1 - beta1) * grad
            self.v[key] = beta2 * self.v[key] + (1 - beta2) * (grad * grad)
            m_hat = self.m[key] / (1 - beta1 ** self.t)
            v_hat = self.v[key] / (1 - beta2 ** self.t)
            self.params[key] -= lr * m_hat / (np.sqrt(v_hat) + eps)

    def export(self):
        return {k: v.copy() for k, v in self.params.items()}


def _forward_params(params, x):
    z1 = x @ params["W1"] + params["b1"]
    a1 = np.maximum(z1, 0.0)
    out = a1 @ params["W2"] + params["b2"]
    norm = np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-8)
    return out / norm


def encode_text(state, text):
    params = state.get("text") if state else None
    if not params:
        return None
    return _forward_params(params, text_features(text)[None, :])[0]


def train(exemplars, logger=print, time_budget=35.0, max_steps=1400, max_epochs=180, seed=1234):
    """Train the dual encoder on (prompt, doodle) pairs. Returns a plain-dict state."""
    entries = []
    for ex in exemplars or []:
        prompt = str(ex.get("prompt") or ex.get("key") or "").strip()
        paths = ex.get("paths") or []
        if prompt and paths:
            entries.append((prompt, paths))
    n = len(entries)
    if n < MIN_TRAIN_PAIRS:
        logger(f"[neural] skipped: need at least {MIN_TRAIN_PAIRS} prompt-doodle pairs (have {n})")
        return {
            "trained": False,
            "pairs": n,
            "trained_at": datetime.now(timezone.utc).isoformat(),
        }

    x_text = np.stack([text_features(prompt) for prompt, _ in entries]).astype(np.float32)
    x_img = np.stack([render_image_features(paths) for _, paths in entries]).astype(np.float32)

    rng = np.random.default_rng(seed)
    text_net = _MLP(TEXT_DIM, HIDDEN, LATENT, rng)
    img_net = _MLP(IMG_DIM, HIDDEN, LATENT, rng)
    batch_size = min(n, 64)
    steps = 0
    epochs = 0
    loss_sum = 0.0
    loss_count = 0
    start = time.time()
    stop = False

    for epoch in range(max_epochs):
        epochs = epoch + 1
        perm = rng.permutation(n)
        for start_i in range(0, n, batch_size):
            idx = perm[start_i:start_i + batch_size]
            if len(idx) < 2:
                continue
            xb_text = x_text[idx]
            xb_img = x_img[idx]
            t_emb, t_cache = text_net.forward(xb_text, cache=True)
            i_emb, i_cache = img_net.forward(xb_img, cache=True)

            logits = (t_emb @ i_emb.T) / TEMPERATURE
            logits_row = logits - np.max(logits, axis=1, keepdims=True)
            p_row = np.exp(logits_row)
            p_row /= np.sum(p_row, axis=1, keepdims=True)

            logits_col = logits.T - np.max(logits.T, axis=1, keepdims=True)
            p_col = np.exp(logits_col)
            p_col /= np.sum(p_col, axis=1, keepdims=True)

            # Label smoothing keeps the loss above zero and stops the model
            # from pushing pairs apart with extreme confidence.
            batch = len(idx)
            eye = np.eye(batch, dtype=np.float32)
            targets = (1.0 - LABEL_SMOOTHING) * eye + LABEL_SMOOTHING / batch
            d_row = (p_row - targets) / batch
            d_col = (p_col - targets) / batch
            d_logits = d_row + d_col.T

            d_text = (d_logits @ i_emb) / TEMPERATURE
            d_img = (d_logits.T @ t_emb) / TEMPERATURE
            text_net.step(text_net.backward(d_text, t_cache))
            img_net.step(img_net.backward(d_img, i_cache))

            log_row = np.log(np.clip(p_row, 1e-8, 1.0))
            log_col = np.log(np.clip(p_col, 1e-8, 1.0))
            loss = -0.5 * (
                float(np.mean(np.sum(targets * log_row, axis=1)))
                + float(np.mean(np.sum(targets * log_col, axis=1)))
            )
            loss_sum += loss
            loss_count += 1
            steps += 1
            if steps >= max_steps or (time.time() - start) > time_budget:
                stop = True
                break
        if stop:
            break

    mean_loss = loss_sum / loss_count if loss_count else float("nan")

    text_emb = text_net.forward(x_text)
    img_emb = img_net.forward(x_img)

    # Top-1 retrieval accuracy and a sensible similarity threshold, checked in chunks.
    correct = 0
    positive_sims = []
    threshold = 0.2
    chunk = 512
    for start_i in range(0, n, chunk):
        end_i = min(n, start_i + chunk)
        sims = text_emb[start_i:end_i] @ img_emb.T
        targets = np.arange(start_i, end_i)
        correct += int(np.sum(np.argmax(sims, axis=1) == targets))
        row_diag = sims[np.arange(end_i - start_i), targets]
        positive_sims.extend(float(v) for v in row_diag)
    accuracy = correct / n if n else 0.0
    median_pos = float(np.median(positive_sims)) if positive_sims else 0.0
    threshold = max(0.18, min(0.5, median_pos * 0.62))

    state = {
        "trained": True,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "pairs": n,
        "steps": steps,
        "epochs": epochs,
        "loss": float(mean_loss) if math.isfinite(mean_loss) else None,
        "accuracy": round(float(accuracy), 4),
        "positive_similarity": round(median_pos, 4),
        "threshold": round(float(threshold), 4),
        "elapsed": round(time.time() - start, 2),
        "text": text_net.export(),
        "image": img_net.export(),
        "image_embeddings": img_emb,
    }
    logger(
        f"[neural] trained on {n} prompt-doodle pairs for {steps} steps in {state['elapsed']}s: "
        f"loss={state['loss']} top1={state['accuracy']} pos-sim={state['positive_similarity']}"
    )
    return state


def summary(state):
    if not state:
        return {"trained": False}
    return {
        "trained": bool(state.get("trained")),
        "pairs": state.get("pairs", 0),
        "steps": state.get("steps", 0),
        "loss": state.get("loss"),
        "accuracy": state.get("accuracy"),
        "positive_similarity": state.get("positive_similarity"),
        "trained_at": state.get("trained_at"),
    }
