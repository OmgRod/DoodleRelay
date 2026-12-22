import argparse
import json
import os
import re
from collections import defaultdict
from pathlib import Path

from prompt_bank import SUBJECTS, normalize_prompt

SUBJECT_SLUGS = {
    re.sub(r"[^a-z0-9]+", "_", s.lower()).strip("_"): s.lower()
    for s in SUBJECTS
}


def pick_bucket(prompt: str) -> str:
    text = f" {normalize_prompt(prompt)} "
    # Match longest subject names first (e.g. "slice of pizza" before "pizza")
    for slug, subj in sorted(SUBJECT_SLUGS.items(), key=lambda x: -len(x[1])):
        if f" {subj} " in text:
            return slug
    return "_other"


def main() -> None:
    parser = argparse.ArgumentParser(description="Pack per-item cache JSONs into subject buckets.")
    parser.add_argument("--cache-dir", default=os.getenv("CACHE_DIR", "./doodle_cache"))
    parser.add_argument("--delete-items", action="store_true", help="Remove items/ after packing")
    args = parser.parse_args()

    cache_dir = Path(args.cache_dir)
    items_dir = cache_dir / "items"
    buckets_dir = cache_dir / "buckets"
    buckets_dir.mkdir(parents=True, exist_ok=True)

    manifest_path = cache_dir / "manifest.json"
    old_manifest = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.exists() else {}
    id_to_keys: dict[str, list[str]] = defaultdict(list)
    for k, v in old_manifest.items():
        if isinstance(v, str):
            id_to_keys[v].append(k)

    buckets: dict[str, dict[str, dict]] = defaultdict(dict)
    new_manifest: dict[str, str] = {}

    for item_file in sorted(items_dir.glob("*.json")):
        data = json.loads(item_file.read_text(encoding="utf-8"))
        item_id = item_file.stem
        prompt = str(data.get("prompt") or item_id)
        key = normalize_prompt(data.get("key") or prompt)
        bucket = pick_bucket(prompt)

        entry = {
            "id": item_id,
            "prompt": prompt,
            "paths": data.get("paths") or [],
        }
        buckets[bucket][key] = entry

        keys = id_to_keys.get(item_id) or [key]
        for k in keys:
            new_manifest[normalize_prompt(k)] = bucket

    for bucket, records in buckets.items():
        out_path = buckets_dir / f"{bucket}.json"
        tmp = out_path.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(records, separators=(",", ":")), encoding="utf-8")
        tmp.replace(out_path)

    tmp_manifest = manifest_path.with_suffix(".json.tmp")
    tmp_manifest.write_text(json.dumps(new_manifest, separators=(",", ":")), encoding="utf-8")
    tmp_manifest.replace(manifest_path)

    if args.delete_items:
        for f in items_dir.glob("*.json"):
            f.unlink()
        try:
            items_dir.rmdir()
        except OSError:
            pass

    print(f"Packed {len(new_manifest)} entries into {len(buckets)} bucket files.")


if __name__ == "__main__":
    main()
