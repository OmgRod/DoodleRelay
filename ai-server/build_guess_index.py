"""Build the guess similarity index from the packed doodle cache."""

import argparse
import json
import os
import time
from pathlib import Path

import numpy as np
from PIL import Image

from guess_features import FEATURE_DIM, feature_for_image, render_paths_array


def main() -> None:
    parser = argparse.ArgumentParser(description="Build guess image-similarity index.")
    parser.add_argument("--cache-dir", default=os.getenv("CACHE_DIR", "./doodle_cache"))
    parser.add_argument("--out", default=None)
    args = parser.parse_args()

    cache_dir = Path(args.cache_dir)
    manifest_path = cache_dir / "manifest.json"
    buckets_dir = cache_dir / "buckets"
    out_path = Path(args.out) if args.out else cache_dir / "guess_index.npz"

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    buckets = sorted({str(v) for v in manifest.values()})

    keys: list[str] = []
    feats: list[np.ndarray] = []
    started = time.time()

    for bucket_name in buckets:
        bucket_file = buckets_dir / f"{bucket_name}.json"
        if not bucket_file.exists():
            continue
        records = json.loads(bucket_file.read_text(encoding="utf-8"))
        if not isinstance(records, dict):
            continue
        for key, record in records.items():
            paths = record.get("paths") if isinstance(record, dict) else None
            if not paths:
                continue
            img = Image.fromarray(render_paths_array(paths), mode="RGB")
            feat = feature_for_image(img)
            if not np.any(feat):
                continue
            keys.append(key)
            feats.append(feat)

    if not feats:
        raise SystemExit("No cached drawings found to index.")

    matrix = np.stack(feats).astype(np.float16)
    tmp_path = out_path.with_name(out_path.stem + ".tmp.npz")
    np.savez_compressed(
        tmp_path,
        keys=np.array(keys, dtype=np.str_),
        features=matrix,
    )
    tmp_path.replace(out_path)

    size_mb = out_path.stat().st_size / (1024 * 1024)
    print(
        f"Indexed {len(keys)} drawings ({FEATURE_DIM} dims) in {time.time() - started:.1f}s "
        f"-> {out_path} ({size_mb:.1f} MB)"
    )


if __name__ == "__main__":
    main()
