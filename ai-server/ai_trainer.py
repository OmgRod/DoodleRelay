"""Lightweight bot trainer for Doodle Relay.

Uses only Python standard library data structures (token index + bigram prompt
model) on top of the existing numpy/opencv stack. It reads public doodles from
Postgres, stores them as human drawing exemplars, and builds a small prompt
generator from public prompts and the built-in prompt bank.
"""

import json
import math
import os
import random
import re
import threading
import time
from collections import Counter, defaultdict, deque
from datetime import datetime, timezone

import ai_neural
import prompt_bank

W = 232
H = 216
PALETTE_RGB = [
    (44, 34, 73), (255, 72, 138), (255, 146, 62), (255, 206, 72),
    (46, 213, 152), (66, 152, 237), (163, 91, 224), (250, 250, 255),
]
HEX_RE = re.compile(r"^#[0-9a-fA-F]{6}$")
STOPWORDS = {
    "a", "an", "the", "in", "on", "at", "with", "of", "for", "to", "and",
    "or", "who", "is", "are", "was", "very", "while", "from", "like", "its",
    # relation words describe placement, not the object itself
    "among", "between", "beside", "behind", "above", "below", "near", "next",
    "into", "through", "across", "around", "towards", "toward", "by", "as",
}
TOKEN_RE = re.compile(r"[a-z0-9']+")
WORD_RE = re.compile(r"[a-z0-9']+")
RECENT_PROMPTS = deque(maxlen=250)
MODEL_LOCK = threading.RLock()
MODEL = {
    "trained_at": None,
    "public_doodles": 0,
    "exemplars": [],
    "token_index": {},
    "prompt_model": {"starts": {}, "bigrams": {}},
    "max_level": 0,
}


def _db_url():
    raw = (
        os.getenv("AI_DATABASE_URL")
        or os.getenv("DATABASE_URL")
        or "postgresql://doodlerelay:doodlerelay_password@postgres:5432/doodlerelay"
    )
    return raw.split("?", 1)[0]


def _normalize_prompt(text):
    return " ".join(str(text or "").lower().split()).strip()


def _tokens(text):
    return {
        w for w in TOKEN_RE.findall(_normalize_prompt(text))
        if len(w) > 1 and w not in STOPWORDS and w not in SKIP_CONCEPT_WORDS
    }


def _words(text):
    return WORD_RE.findall(str(text or "").lower())


def _loads(value):
    if isinstance(value, str):
        try:
            return json.loads(value)
        except Exception:
            return []
    return value


def _hex_to_palette_index(hex_value):
    r = int(hex_value[1:3], 16)
    g = int(hex_value[3:5], 16)
    b = int(hex_value[5:7], 16)
    return min(
        range(len(PALETTE_RGB)),
        key=lambda i: (r - PALETTE_RGB[i][0]) ** 2 + (g - PALETTE_RGB[i][1]) ** 2 + (b - PALETTE_RGB[i][2]) ** 2,
    )


def _path_color(item):
    """Keep the exact saved hex colour and pick its nearest palette index."""
    raw_hex = item.get("hex")
    hex_value = raw_hex.strip() if isinstance(raw_hex, str) else ""
    if HEX_RE.match(hex_value):
        hex_value = hex_value.upper()
        return _hex_to_palette_index(hex_value), hex_value
    raw_color = item.get("color") if item.get("color") is not None else item.get("c", 0)
    try:
        color = int(raw_color)
    except Exception:
        color = 0
    if color < 0:
        color = 0
    return color % 8, None


def _normalize_paths(raw):
    data = _loads(raw)
    if not isinstance(data, list):
        return []
    paths = []
    for item in data:
        if not isinstance(item, dict):
            continue
        points = []
        if isinstance(item.get("points"), list):
            pts = item.get("points")
            coords = []
            for pt in pts:
                if isinstance(pt, (list, tuple)) and len(pt) >= 2:
                    coords.append([float(pt[0]), float(pt[1])])
            if coords:
                max_x = max(abs(p[0]) for p in coords)
                max_y = max(abs(p[1]) for p in coords)
                if max_x <= 1.6 and max_y <= 1.6:
                    coords = [[x * W, y * H] for x, y in coords]
                points = [[round(max(0, min(W, x)), 1), round(max(0, min(H, y)), 1)] for x, y in coords]
            color, hex_value = _path_color(item)
            radius = item.get("radius", 2)
        else:
            flat = item.get("p")
            if not isinstance(flat, list):
                continue
            for i in range(0, len(flat) - 1, 2):
                try:
                    x, y = float(flat[i]), float(flat[i + 1])
                except Exception:
                    continue
                points.append([round(max(0, min(W, x * W)), 1), round(max(0, min(H, y * H)), 1)])
            color, hex_value = _path_color(item)
            radius = 3 if int(item.get("s") or 1) >= 2 else 2
        if len(points) < 2:
            continue
        if len(points) > 56:
            step = max(1, len(points) // 48)
            points = points[::step] + [points[-1]]
        radius = 3 if int(radius or 2) >= 3 else 2
        path = {"color": color, "radius": radius, "points": points}
        if hex_value:
            path["hex"] = hex_value
        paths.append(path)
    return paths[:80]


def _stroke_points(paths):
    return sum(len(p.get("points") or []) for p in paths or [])


def _fetch_public_doodles(limit=4000):
    import psycopg2

    limit = max(1, int(limit))
    conn = psycopg2.connect(_db_url(), connect_timeout=6)
    try:
        conn.set_session(readonly=True, autocommit=True)
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT d.prompt, d.strokes, d.ar, d.created_date
                FROM "Doodle" d
                LEFT JOIN "User" u ON u.id = d.created_by_id
                WHERE d.hidden = false
                  AND (
                    d.visibility = 'ai_only'
                    OR (
                      d.visibility = 'public'
                      AND u.id IS NOT NULL
                      AND u."showDoodles" = true
                      AND (
                        u."profileVisibility" = 'public'
                        OR (u."profileVisibility" IS NULL AND u."isProfilePublic" = true)
                      )
                    )
                  )
                ORDER BY d.created_date DESC
                LIMIT %s
                """,
                (limit,),
            )
            return cur.fetchall()
    finally:
        conn.close()


def _build_model(rows):
    exemplars = []
    by_key = defaultdict(int)
    prompts = []
    valid_count = 0
    max_level = 0
    for row in rows or []:
        prompt = str(row[0] or "").strip()
        key = _normalize_prompt(prompt)
        if not key:
            continue
        paths = _normalize_paths(row[1])
        if not paths:
            continue
        valid_count += 1
        prompts.append(prompt)
        if by_key[key] >= 3:
            continue
        by_key[key] += 1
        tok = sorted(_tokens(key))
        exemplars.append(
            {
                "id": f"ex{len(exemplars)}",
                "key": key,
                "prompt": prompt,
                "tokens": tok,
                "ar": float(row[2] or (4 / 3)),
                "paths": paths,
                "complexity": _stroke_points(paths),
            }
        )
        if len(exemplars) >= 3500:
            break

    token_index = defaultdict(list)
    for ex in exemplars:
        for tok in ex["tokens"]:
            token_index[tok].append(ex["id"])

    corpus = prompts + list(prompt_bank.SUGGESTIONS)
    starts = Counter()
    bigrams = defaultdict(Counter)
    for text in corpus:
        words = _words(text)
        if len(words) < 2 or len(words) > 18:
            continue
        starts[words[0]] += 1
        bigrams["<s>"][words[0]] += 1
        for a, b in zip(words, words[1:]):
            bigrams[a][b] += 1
        bigrams[words[-1]]["<e>"] += 1

    prompt_model = {
        "starts": dict(starts),
        "bigrams": {word: dict(nexts) for word, nexts in bigrams.items()},
    }
    return {
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "public_doodles": valid_count,
        "exemplars": exemplars,
        "token_index": dict(token_index),
        "prompt_model": prompt_model,
        "max_level": max_level,
        "guess_features": None,
        "guess_prompts": [],
    }


def _build_guess_index(exemplars):
    """Render trained public doodles into compact features so bots can guess too."""
    try:
        import numpy as np
        from PIL import Image
        from guess_features import feature_for_image, render_paths_array
    except Exception:
        return None, []
    vectors = []
    prompts = []
    for ex in exemplars[:2000]:
        paths = ex.get("paths") or []
        if not paths:
            continue
        img = Image.fromarray(render_paths_array(paths))
        feat = feature_for_image(img)
        if np.any(feat):
            vectors.append(feat)
            prompts.append(ex.get("prompt") or ex.get("key") or "")
    if not vectors:
        return None, []
    return np.stack(vectors).astype(np.float32), prompts


def guess_from_image(img, hints=None):
    """Lightweight local guesser using the trained public-doodle feature index."""
    import numpy as np
    from guess_features import feature_for_image

    with MODEL_LOCK:
        features = MODEL.get("guess_features")
        prompts = MODEL.get("guess_prompts") or []
    if features is None or not prompts or len(features) == 0:
        return None, 0.0
    query = feature_for_image(img)
    if not np.any(query):
        return None, 0.0
    scores = features @ query
    hint_tokens = set()
    for hint in hints or []:
        hint_tokens |= _tokens(str(hint))
    if hint_tokens:
        boost = np.zeros(len(scores), dtype=np.float32)
        for i, prompt in enumerate(prompts):
            overlap = len(hint_tokens & _tokens(prompt))
            if overlap:
                boost[i] = 0.12 * min(1.0, overlap / len(hint_tokens))
        scores = scores + boost
    top_n = min(5, len(scores))
    top_idx = np.argpartition(-scores, top_n - 1)[:top_n]
    top_idx = top_idx[np.argsort(-scores[top_idx])]
    best = float(scores[top_idx[0]])
    close = [int(i) for i in top_idx if float(scores[i]) >= best - 0.01]
    chosen = random.Random().choice(close) if close else int(top_idx[0])
    return prompts[chosen], max(0.0, min(1.0, float(scores[chosen])))


def train_from_db(retries=30, delay=2.0, logger=print):
    """Load public doodles and rebuild the model. Retries until Postgres is ready."""
    attempts = max(1, int(retries))
    limit = int(os.getenv("TRAIN_MAX_DOODLES", "4000"))
    last_error = None
    for attempt in range(attempts):
        try:
            rows = _fetch_public_doodles(limit)
            model = _build_model(rows)
            try:
                model["neural"] = ai_neural.train(model["exemplars"], logger=logger)
            except Exception as exc:
                logger(f"[neural] training failed: {exc}")
                model["neural"] = None
            try:
                _label_parts(model, logger=logger)
            except Exception as exc:
                logger(f"[vision] part naming failed: {exc}")
            guess_features, guess_prompts = _build_guess_index(model["exemplars"])
            model["guess_features"] = guess_features
            model["guess_prompts"] = guess_prompts
            with MODEL_LOCK:
                MODEL.clear()
                MODEL.update(model)
            logger(
                f"[trainer] trained on {model['public_doodles']} public/admin-training doodles, "
                f"{len(model['exemplars'])} exemplars at {model['trained_at']}"
            )
            return True
        except Exception as exc:
            last_error = exc
            if attempt < attempts - 1:
                time.sleep(delay)
    logger(f"[trainer] training skipped: {last_error}")
    return False


def stats():
    with MODEL_LOCK:
        return {
            "trained_at": MODEL.get("trained_at"),
            "public_doodles": MODEL.get("public_doodles", 0),
            "exemplars": len(MODEL.get("exemplars") or []),
            "prompt_tokens": len((MODEL.get("token_index") or {}).keys()),
            "neural": ai_neural.summary(MODEL.get("neural")),
        }


def _weighted_pick(counter, rng):
    if not counter:
        return None
    items = list(counter.items())
    total = sum(max(0, int(w)) for _, w in items)
    if total <= 0:
        return items[0][0]
    roll = rng.uniform(0, total)
    acc = 0.0
    for key, weight in items:
        acc += max(0, int(weight))
        if roll <= acc:
            return key
    return items[-1][0]


def _markov_prompt(prompt_model, rng):
    starts = prompt_model.get("starts") or {}
    bigrams = prompt_model.get("bigrams") or {}
    word = _weighted_pick(starts, rng)
    if not word:
        return ""
    words = [word]
    for _ in range(14):
        nxt = bigrams.get(word) or {}
        choices = {k: v for k, v in nxt.items() if k != "<e>"}
        end_weight = nxt.get("<e>", 0)
        if not choices:
            break
        if len(words) >= 5 and end_weight and rng.random() < 0.32:
            break
        word = _weighted_pick(choices, rng)
        if not word:
            break
        words.append(word)
    text = " ".join(words).strip()
    if not (2 <= len(words) <= 15):
        return ""
    if words[-1] in {"a", "an", "the", "in", "on", "at", "with", "of", "for", "to", "and", "or", "who"}:
        return ""
    return text[:1].upper() + text[1:]


def generate_prompt(exclude=None):
    """Generate a fresh, grammatical prompt from the prompt bank."""
    rng = random.Random()
    exclude_key = _normalize_prompt(exclude)
    for _ in range(28):
        text = prompt_bank.generate_suggestion(rng)
        text = " ".join(str(text or "").split()).strip(" .,!?")
        key = _normalize_prompt(text)
        if len(key) < 8 or len(key) > 90:
            continue
        if key == exclude_key or key in RECENT_PROMPTS:
            continue
        RECENT_PROMPTS.append(key)
        return text
    return prompt_bank.random_suggestion(exclude=exclude)


def find_exemplar(prompt, style="any"):
    """Find a real public doodle that matches the prompt, if one exists."""
    key = _normalize_prompt(prompt)
    if not key:
        return None
    with MODEL_LOCK:
        exemplars = list(MODEL.get("exemplars") or [])
        token_index = dict(MODEL.get("token_index") or {})
    if not exemplars:
        return None

    exact = [ex for ex in exemplars if ex.get("key") == key]
    pool = exact
    if not pool:
        query_tokens = _tokens(key)
        if not query_tokens:
            return None
        by_id = {ex["id"]: ex for ex in exemplars}
        scores = Counter()
        for tok in query_tokens:
            for ex_id in token_index.get(tok, ()):
                scores[ex_id] += 1
        if not scores:
            return None
        threshold = max(1, math.ceil(len(query_tokens) * 0.34))
        good = [by_id[ex_id] for ex_id, score in scores.items() if score >= threshold and ex_id in by_id]
        if not good:
            return None
        pool = sorted(good, key=lambda ex: scores.get(ex["id"], 0), reverse=True)[:8]

    if style == "lazy":
        pool = sorted(pool, key=lambda ex: ex.get("complexity", 0))[:3]
        return random.Random().choice(pool)
    if style == "tryhard":
        pool = sorted(pool, key=lambda ex: ex.get("complexity", 0), reverse=True)[:3]
        return random.Random().choice(pool)
    return random.Random().choice(pool[:6])


SKIP_CONCEPT_WORDS = {
    "wearing", "wear", "holds", "holding", "hold", "reading", "reads", "read",
    "riding", "rides", "ride", "racing", "races", "race", "looking", "looks",
    "late", "deeply", "tiny", "offended", "regrets", "zero", "under", "over",
    "inside", "onto", "carrying", "carries", "sitting", "sits", "standing", "stands",
    "holding", "eating", "eats", "drinking", "drinks", "playing", "plays",
    "judging", "judged",
    # colour and size words describe style, not an object
    "black", "white", "red", "blue", "green", "yellow", "pink", "purple",
    "orange", "mint", "brown", "grey", "gray", "colour", "color", "colorful",
    "colourful", "tall", "big", "small", "large", "long", "huge", "am", "pm",
}
JUNK_KEY_RE = re.compile(
    r"^(?:(?:mint|yellow|purple|pink|blue|orange|green|red|white|black)\s+)?"
    r"(?:blank canvas|big scribble|scribble|long object|tall tower|sketch)$"
)


def _is_junk_exemplar(ex):
    key = ex.get("key") or ""
    if JUNK_KEY_RE.match(key):
        return True
    if "??" in key or not re.search(r"[aeiouy]", key):
        return True
    if re.search(r"\b(default|test|testing|untitled|rthtrrh)\b", key):
        return True
    return False


PHRASE_GROUPS = [
    (("party hats", "party hat", "birthday hat", "birthday hats"), "partyhat"),
    (("ice cream",), "icecream"),
    (("hot dog", "hotdog"), "hotdog"),
    (("light bulb",), "bulb"),
    (("tax return", "tax returns"), "taxreturn"),
]
LABEL_DISPLAY = {
    "partyhat": "party hat",
    "icecream": "ice cream",
    "hotdog": "hot dog",
    "taxreturn": "tax return",
    "bulb": "light bulb",
}
ACCESSORY_WORDS = {
    "hat", "partyhat", "crown", "sunglasses", "glasses", "mask", "scarf",
    "bowtie", "bow", "tie", "cape", "helmet", "backpack", "nerd", "jetpack",
    "necklace", "earring", "ring", "bracelet", "watch",
}
MAX_PARTS = 5


def _stem(word):
    w = word.lower()
    if w in ("glasses", "sunglasses", "clothes", "series", "dress", "cactus"):
        return w
    if len(w) > 3 and w.endswith("ies"):
        return w[:-3] + "y"
    if len(w) > 3 and w.endswith("s") and not w.endswith(("ss", "us", "is")):
        return w[:-1]
    return w


def _label_display(tag):
    return LABEL_DISPLAY.get(tag, tag.replace("_", " "))


def _label_tag(label):
    text = " ".join(str(label or "").lower().split())
    for tag, shown in LABEL_DISPLAY.items():
        if text == shown:
            return tag
    return _stem(text.replace(" ", "")) if " " in text else _stem(text)


def _phrase_text(prompt):
    text = " " + re.sub(r"[^a-z0-9 ]+", " ", str(prompt or "").lower()) + " "
    for phrases, tag in PHRASE_GROUPS:
        for phrase in phrases:
            text = text.replace(f" {phrase} ", f" {tag} ")
    return text


def _ordered_concepts(prompt):
    """Subject concepts in the prompt (accessories are handled separately)."""
    words = _phrase_text(prompt).split()
    out = []
    for word in words:
        if len(word) <= 1 or word in STOPWORDS or word in SKIP_CONCEPT_WORDS:
            continue
        word = _stem(word)
        if word in ACCESSORY_WORDS or word in STOPWORDS or word in SKIP_CONCEPT_WORDS:
            continue
        if word not in out:
            out.append(word)
    return out


def _accessory_words(prompt):
    out = set()
    for word in _phrase_text(prompt).split():
        if word in ACCESSORY_WORDS:
            out.add(word)
        elif _stem(word) in ACCESSORY_WORDS:
            out.add(_stem(word))
    return out


PART_PALETTE = [
    (44, 34, 73), (255, 72, 138), (255, 146, 62), (255, 206, 72),
    (46, 213, 152), (66, 152, 237), (163, 91, 224), (120, 120, 140),
]


def _path_points(path):
    return [p for p in (path.get("points") or []) if len(p) >= 2]


def _bbox_of_paths(paths):
    pts = [p for path in paths for p in _path_points(path)]
    if not pts:
        return None
    xs = [float(p[0]) for p in pts]
    ys = [float(p[1]) for p in pts]
    return min(xs), min(ys), max(xs), max(ys)


def _split_paths_into_parts(paths):
    """Split a doodle into groups of strokes that touch. Small marks inside a
    bigger shape (eyes, mouth) stay with that shape."""
    if not paths:
        return []
    try:
        import cv2
        import numpy as np
    except Exception:
        return [list(paths)]
    mask = np.zeros((H, W), dtype=np.uint8)
    for path in paths:
        pts = _path_points(path)
        if len(pts) < 2:
            continue
        arr = np.array([[int(round(float(p[0]))), int(round(float(p[1])))] for p in pts], dtype=np.int32).reshape(-1, 1, 2)
        cv2.polylines(mask, [arr], False, 255, 3 if path.get("radius") == 3 else 2)
    count, labels = cv2.connectedComponents(mask, connectivity=8)
    if count <= 1:
        return [list(paths)]
    buckets = defaultdict(list)
    for path in paths:
        pts = _path_points(path)
        if len(pts) < 2:
            continue
        hits = Counter()
        for p in pts:
            x = max(0, min(W - 1, int(round(float(p[0])))))
            y = max(0, min(H - 1, int(round(float(p[1])))))
            for val in set(int(v) for v in labels[max(0, y - 1):y + 2, max(0, x - 1):x + 2].ravel()):
                if val:
                    hits[val] += 1
        if hits:
            buckets[hits.most_common(1)[0][0]].append(path)
    groups = []
    for group in buckets.values():
        bbox = _bbox_of_paths(group)
        if bbox:
            groups.append({"paths": group, "bbox": bbox, "points": sum(len(_path_points(p)) for p in group)})
    if len(groups) <= 1:
        return [paths]
    groups.sort(key=lambda g: g["points"], reverse=True)
    merged = []
    for group in groups:
        x0, y0, x1, y1 = group["bbox"]
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        holder = None
        for big in merged:
            bx0, by0, bx1, by1 = big["bbox"]
            if bx0 - 2 <= cx <= bx1 + 2 and by0 - 2 <= cy <= by1 + 2 and group["points"] < big["points"] * 0.4:
                holder = big
                break
        if holder is not None:
            holder["paths"].extend(group["paths"])
            holder["points"] += group["points"]
            hb = _bbox_of_paths(holder["paths"])
            if hb:
                holder["bbox"] = hb
        else:
            merged.append(group)
    return [g["paths"] for g in merged]


def _render_part_image(paths, size=224):
    """Render one part on a white square for the vision model."""
    try:
        import cv2
        import numpy as np
    except Exception:
        return None
    bbox = _bbox_of_paths(paths)
    if not bbox:
        return None
    x0, y0, x1, y1 = bbox
    bw, bh = max(1.0, x1 - x0), max(1.0, y1 - y0)
    scale = (size * 0.8) / max(bw, bh)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    canvas = np.full((size, size, 3), 255, dtype=np.uint8)
    for path in paths:
        pts = _path_points(path)
        if len(pts) < 2:
            continue
        color = PART_PALETTE[int(path.get("color", 0)) % len(PART_PALETTE)]
        arr = np.array([[(float(p[0]) - cx) * scale + size / 2, (float(p[1]) - cy) * scale + size / 2] for p in pts], dtype=np.int32).reshape(-1, 1, 2)
        cv2.polylines(canvas, [arr], False, color, 4 if path.get("radius") == 3 else 3, cv2.LINE_AA)
    return canvas


def _label_parts(model, logger=print):
    """Use the small vision model to name each separate object in a doodle."""
    try:
        import ai_vision
    except Exception as exc:
        logger(f"[vision] not available: {exc}")
        return
    if not ai_vision.available():
        logger("[vision] model files missing, using whole-doodle matching")
        return
    max_ex = max(1, int(os.getenv("VISION_MAX_EXEMPLARS", "800")))
    labeled = 0
    parts_total = 0
    for ex in (model.get("exemplars") or [])[:max_ex]:
        if _is_junk_exemplar(ex):
            continue
        key = ex.get("key") or ""
        tags = list(_ordered_concepts(key))
        accessories = sorted(_accessory_words(key) - set(tags))
        tags.extend(accessories)
        if not tags:
            continue
        groups = _split_paths_into_parts(ex.get("paths") or [])
        if not groups:
            continue
        images = [_render_part_image(group) for group in groups]
        keep = [(g, im) for g, im in zip(groups, images) if im is not None]
        if not keep:
            continue
        labels = [_label_display(tag) for tag in tags]
        predictions = ai_vision.classify_images([im for _, im in keep], labels)
        if not predictions:
            continue
        parts = []
        seen = Counter()
        for (group, _), (label, score) in zip(keep, predictions):
            tag = _label_tag(label)
            if tag not in tags:
                continue
            # Keep one part per label first; extra copies of the same label are skipped.
            if seen[tag] >= 1 and len(tags) > 1:
                continue
            seen[tag] += 1
            bbox = _bbox_of_paths(group)
            if not bbox:
                continue
            parts.append({
                "label": tag,
                "paths": group,
                "bbox": [round(v, 1) for v in bbox],
                "score": round(float(score), 4),
            })
        if parts:
            ex["parts"] = parts
            labeled += 1
            parts_total += len(parts)
    logger(f"[vision] named {parts_total} objects in {labeled} doodles")


def _plan_covers_prompt(prompt, plan):
    """True when every subject concept in the prompt has a matching part."""
    if not plan or plan.get("mode") == "procedural":
        return False
    if plan.get("mode") == "exact":
        return True
    concepts = _ordered_concepts(prompt)
    wanted_acc = _accessory_words(prompt)
    if not concepts and not wanted_acc:
        return plan.get("mode") == "exact"
    found = set()
    found_acc = set()
    for part in plan.get("parts") or []:
        label = part.get("label") or ""
        if label:
            found.add(label)
            if label in ACCESSORY_WORDS:
                found_acc.add(label)
        found.update(_ordered_concepts(part.get("prompt") or ""))
    return all(concept in found for concept in concepts) and all(acc in found_acc for acc in wanted_acc)


def generate_drawable_prompt(exclude=None, style="any"):
    """Pick a prompt the model has matching training parts for.
    Prefers a real training prompt so the prompt and drawing match exactly."""
    exclude_key = _normalize_prompt(exclude)
    with MODEL_LOCK:
        exemplars = list(MODEL.get("exemplars") or [])
    choices = []
    for ex in exemplars:
        key = ex.get("key") or ""
        if not key or key == exclude_key or _is_junk_exemplar(ex):
            continue
        if len(key) < 8 or _ordered_concepts(key) != _ordered_concepts(ex.get("prompt") or ""):
            continue
        if _ordered_concepts(key) or _accessory_words(key):
            choices.append(ex)
    random.Random().shuffle(choices)
    for ex in choices[:16]:
        prompt = ex.get("prompt") or ex.get("key") or ""
        plan = plan_drawing(prompt, style=style)
        if plan.get("mode") == "exact" and _plan_covers_prompt(prompt, plan):
            return prompt, plan
    last_prompt = ""
    last_plan = {"mode": "procedural", "parts": []}
    for _ in range(24):
        prompt = generate_prompt(exclude=exclude)
        plan = plan_drawing(prompt, style=style)
        last_prompt, last_plan = prompt, plan
        if _plan_covers_prompt(prompt, plan):
            return prompt, plan
    for ex in choices[:12]:
        prompt = ex.get("prompt") or ex.get("key") or ""
        plan = plan_drawing(prompt, style=style)
        if _plan_covers_prompt(prompt, plan):
            return prompt, plan
    return last_prompt, last_plan


def _whole_exemplar_parts(exemplars, img_emb, query_vec, concepts, wanted_acc, style, used=None, limit=None):
    """Greedy pick of whole real training doodles for the wanted concepts."""
    concepts = set(concepts)
    wanted_acc = set(wanted_acc)
    used = set(used or ())
    limit = MAX_PARTS if limit is None else max(0, int(limit))
    if not concepts and not wanted_acc:
        return []
    candidates = []
    for i, ex in enumerate(exemplars):
        if _is_junk_exemplar(ex):
            continue
        ex_key = ex.get("key") or ""
        ex_concepts = set(_ordered_concepts(ex_key))
        ex_acc = _accessory_words(ex_key)
        if not (concepts & ex_concepts) and not (wanted_acc & ex_acc):
            continue
        sim = float(img_emb[i] @ query_vec) if img_emb is not None and query_vec is not None else 0.0
        candidates.append({
            "ex": ex,
            "sim": sim,
            "concepts": ex_concepts,
            "acc": ex_acc,
            "extra": len(ex_concepts - concepts),
            "acc_extra": len(ex_acc - wanted_acc),
        })
    if not candidates:
        return []
    remaining = set(concepts)
    parts = []
    while (remaining or (not parts and wanted_acc)) and len(parts) < limit:
        best = None
        for cand in candidates:
            ex = cand["ex"]
            if ex["id"] in used:
                continue
            shared = len(remaining & cand["concepts"])
            acc_hit = len(wanted_acc & cand["acc"]) if not parts else 0
            if not shared and not acc_hit:
                continue
            score = cand["sim"] + 0.15 * shared - 0.06 * cand["extra"] - 0.22 * cand["acc_extra"] + 0.08 * acc_hit
            if style == "lazy":
                score -= 0.001 * ex.get("complexity", 0)
            elif style == "tryhard":
                score += 0.001 * ex.get("complexity", 0)
            if best is None or score > best[0]:
                best = (score, shared, acc_hit, cand)
        if best is None:
            break
        score, shared, acc_hit, cand = best
        ex = cand["ex"]
        used.add(ex["id"])
        shared_concepts = sorted(remaining & cand["concepts"])
        parts.append({
            "id": ex["id"],
            "paths": ex["paths"],
            "label": shared_concepts[0] if shared_concepts else (sorted(wanted_acc & cand["acc"]) or ["object"])[0],
            "wearable": bool((not shared_concepts) and (wanted_acc & cand["acc"])),
            "prompt": ex.get("prompt"),
            "source": "trained_public",
            "score": round(float(cand["sim"]), 4),
        })
        if shared:
            remaining -= cand["concepts"]
        elif acc_hit:
            break
    return parts


def plan_drawing(prompt, style="any"):
    """Use the trained model to pick real training drawings for a prompt.

    Each training doodle is split into separate objects and a small vision
    model names them. The prompt's objects are then gathered from any doodle
    and placed together: a cat, a bear, honey and a party hat can come from
    different source drawings.
    """
    key = _normalize_prompt(prompt)
    empty = {"mode": "procedural", "source": "procedural", "parts": []}
    if not key:
        return empty
    with MODEL_LOCK:
        exemplars = list(MODEL.get("exemplars") or [])
        state = MODEL.get("neural")
    if not exemplars:
        return empty

    exact = [ex for ex in exemplars if ex.get("key") == key and not _is_junk_exemplar(ex)]
    if exact:
        pool = exact
        if style == "lazy":
            pool = sorted(pool, key=lambda ex: ex.get("complexity", 0))[:3]
        elif style == "tryhard":
            pool = sorted(pool, key=lambda ex: ex.get("complexity", 0), reverse=True)[:3]
        chosen = random.Random().choice(pool[:6])
        return {
            "mode": "exact",
            "source": "trained_public",
            "score": 1.0,
            "parts": [{
                "id": chosen["id"],
                "paths": chosen["paths"],
                "label": key,
                "prompt": chosen.get("prompt"),
                "source": "trained_public",
                "score": 1.0,
            }],
        }

    img_emb = state.get("image_embeddings") if isinstance(state, dict) and state.get("trained") else None
    query_vec = ai_neural.encode_text(state, prompt) if img_emb is not None else None

    concepts = _ordered_concepts(prompt)
    required = set(concepts)
    wanted_acc = _accessory_words(prompt)
    if not required and not wanted_acc:
        return empty
    wanted_labels = list(concepts) + [label for label in sorted(wanted_acc) if label not in required]

    # 1) Gather named objects from all training doodles.
    part_cands = defaultdict(list)
    for i, ex in enumerate(exemplars):
        if _is_junk_exemplar(ex):
            continue
        ex_parts = ex.get("parts") or []
        if not ex_parts:
            continue
        sim = float(img_emb[i] @ query_vec) if img_emb is not None and query_vec is not None else 0.0
        for part in ex_parts:
            label = part.get("label")
            if label in wanted_labels:
                part_cands[label].append({"ex": ex, "part": part, "sim": sim})

    parts = []
    used_sources = set()
    for label in wanted_labels:
        options = part_cands.get(label) or []
        if not options:
            continue
        best = None
        for cand in options:
            ex = cand["ex"]
            part = cand["part"]
            extra_acc = len(_accessory_words(ex.get("key") or "") - wanted_acc)
            score = cand["sim"] + 0.25 + 0.15 * float(part.get("score", 0) or 0) - 0.2 * extra_acc
            if style == "lazy":
                score -= 0.0005 * ex.get("complexity", 0)
            elif style == "tryhard":
                score += 0.0005 * ex.get("complexity", 0)
            if best is None or score > best[0]:
                best = (score, cand)
        if best is None:
            continue
        cand = best[1]
        ex = cand["ex"]
        part = cand["part"]
        used_sources.add(ex["id"])
        parts.append({
            "id": f"{ex['id']}:{label}",
            "paths": part["paths"],
            "label": label,
            "wearable": label in ACCESSORY_WORDS,
            "prompt": ex.get("prompt"),
            "source": "trained_public",
            "score": round(float(cand["sim"]), 4),
            "vision": part.get("score"),
        })

    if parts:
        covered = {part["label"] for part in parts if not part.get("wearable")}
        missing = required - covered
        slots = MAX_PARTS - len(parts)
        if missing and slots > 0:
            extra = _whole_exemplar_parts(
                exemplars, img_emb, query_vec, missing, set(), style,
                used=used_sources, limit=slots,
            )
            parts.extend(extra)
        parts = parts[:MAX_PARTS]
        return {
            "mode": "neural" if len(parts) == 1 else "neural_compose",
            "source": "trained_public",
            "score": round(float(parts[0]["score"]), 4),
            "parts": parts,
        }

    # 2) Fallback: whole training doodles, when no named part matches.
    parts = _whole_exemplar_parts(exemplars, img_emb, query_vec, required, wanted_acc, style)
    if not parts:
        return empty
    return {
        "mode": "neural" if len(parts) == 1 else "neural_compose",
        "source": "trained_public",
        "score": round(float(parts[0]["score"]), 4),
        "parts": parts,
    }
