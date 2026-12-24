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
            color = item.get("color", 0)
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
            color = item.get("c", 0)
            radius = 3 if int(item.get("s") or 1) >= 2 else 2
        if len(points) < 2:
            continue
        if len(points) > 56:
            step = max(1, len(points) // 48)
            points = points[::step] + [points[-1]]
        try:
            color = int(color) % 8
        except Exception:
            color = 0
        radius = 3 if int(radius or 2) >= 3 else 2
        paths.append({"color": color, "radius": radius, "points": points})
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
    """Generate a fresh prompt with tiny template + bigram techniques."""
    rng = random.Random()
    with MODEL_LOCK:
        prompt_model = MODEL.get("prompt_model") or {}
        has_bigrams = bool(prompt_model.get("bigrams"))
    exclude_key = _normalize_prompt(exclude)
    for _ in range(28):
        if has_bigrams and rng.random() < 0.45:
            text = _markov_prompt(prompt_model, rng)
        else:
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
}
JUNK_KEY_RE = re.compile(
    r"^(?:(?:mint|yellow|purple|pink|blue|orange|green|red|white|black)\s+)?"
    r"(?:blank canvas|big scribble|scribble|long object|tall tower|sketch)$"
)


def _is_junk_exemplar(ex):
    key = ex.get("key") or ""
    if JUNK_KEY_RE.match(key):
        return True
    return False


PHRASE_GROUPS = [
    (("party hats", "party hat", "birthday hat", "birthday hats"), "partyhat"),
    (("ice cream",), "icecream"),
    (("hot dog", "hotdog"), "hotdog"),
    (("light bulb",), "bulb"),
]
ACCESSORY_WORDS = {
    "hat", "partyhat", "crown", "sunglasses", "glasses", "mask", "scarf",
    "bowtie", "bow", "tie", "cape", "helmet", "backpack", "nerd", "jetpack",
    "necklace", "earring", "ring", "bracelet", "watch",
}
MAX_PARTS = 3


def _stem(word):
    w = word.lower()
    if w in ("glasses", "sunglasses", "clothes", "series", "dress"):
        return w
    if len(w) > 3 and w.endswith("ies"):
        return w[:-3] + "y"
    if len(w) > 3 and w.endswith("s") and not w.endswith("ss"):
        return w[:-1]
    return w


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


def plan_drawing(prompt, style="any"):
    """Use the trained neural model to pick real public doodles for a prompt.

    A prompt with several subjects (e.g. "cat bear honey") is covered by up to
    MAX_PARTS real training doodles, each chosen for the concepts it shows, so
    the drawing combines those source doodles instead of copying one and
    sticking pre-made parts on it.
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

    exact = [ex for ex in exemplars if ex.get("key") == key]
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

    candidates = []
    for i, ex in enumerate(exemplars):
        if _is_junk_exemplar(ex):
            continue
        ex_key = ex.get("key") or ""
        ex_concepts = set(_ordered_concepts(ex_key))
        ex_acc = _accessory_words(ex_key)
        if not (required & ex_concepts) and not (wanted_acc & ex_acc):
            continue
        sim = float(img_emb[i] @ query_vec) if img_emb is not None and query_vec is not None else 0.0
        candidates.append({
            "ex": ex,
            "sim": sim,
            "concepts": ex_concepts,
            "acc": ex_acc,
            "extra": len(ex_concepts - required),
        })
    if not candidates:
        return empty

    remaining = set(required)
    parts = []
    used = set()
    while (remaining or (not parts and wanted_acc)) and len(parts) < MAX_PARTS:
        best = None
        for cand in candidates:
            ex = cand["ex"]
            if ex["id"] in used:
                continue
            shared = len(remaining & cand["concepts"])
            acc_hit = len(wanted_acc & cand["acc"]) if not parts else 0
            if not shared and not acc_hit:
                continue
            score = cand["sim"] + 0.15 * shared - 0.06 * cand["extra"] + 0.08 * acc_hit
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
        parts.append({
            "id": ex["id"],
            "paths": ex["paths"],
            "label": concepts[0] if concepts else "object",
            "prompt": ex.get("prompt"),
            "source": "trained_public",
            "score": round(float(cand["sim"]), 4),
        })
        if shared:
            remaining -= cand["concepts"]
        elif acc_hit:
            break
    if not parts:
        return empty
    return {
        "mode": "neural" if len(parts) == 1 else "neural_compose",
        "source": "trained_public",
        "score": round(float(parts[0]["score"]), 4),
        "parts": parts,
    }
