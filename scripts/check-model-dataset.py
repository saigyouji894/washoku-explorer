"""Check grouped model datasets and report changes in every data split."""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import re
import sys

SPLITS = {"train", "validation", "holdout"}
LANGUAGES = {"zh", "ja", "mixed"}
KINDS = {"real", "synthetic"}
HASH_PATTERN = re.compile(r"^[a-f0-9]{64}$")


def read_rows(path):
    with path.open(encoding="utf-8-sig") as manifest:
        for line_number, line in enumerate(manifest, 1):
            if line.strip():
                yield json.loads(line), f"{path.name}:{line_number}"


def require_text(row, fields, location):
    for field in fields:
        value = row.get(field)
        if not isinstance(value, str) or not value.strip() or value != value.strip():
            raise ValueError(f"{location}: invalid {field}")


def check_metadata(row, location):
    if not isinstance(row, dict):
        raise ValueError(f"{location}: each line must be a JSON object")
    require_text(row, ("group", "split", "kind", "lang", "variant"), location)
    if ("path" in row) == ("input" in row) or "label" not in row:
        raise ValueError(f"{location}: give one of path or input and an explicit label")
    if "path" in row:
        require_text(row, ("path", "label"), location)
    elif row["input"] is None or row["input"] in ("", [], {}):
        raise ValueError(f"{location}: input is empty")
    if row["split"] not in SPLITS or row["kind"] not in KINDS or row["lang"] not in LANGUAGES:
        raise ValueError(f"{location}: unknown split, sample kind, or language")
    if "path" in row and any(char in row["label"] for char in "\r\n\t"):
        raise ValueError(f"{location}: PaddleOCR labels must fit on one line")
    if row["kind"] == "real":
        require_text(row, ("provenance", "permission"), location)


def track(index, key, split, location, name):
    previous = index.setdefault(key, split)
    if previous != split:
        raise ValueError(f"{location}: {name} crosses splits ({previous}, {split})")


def data_digest(root, row):
    if "input" in row:
        payload = json.dumps(row["input"], ensure_ascii=False, sort_keys=True, separators=(",", ":"))
        return hashlib.sha256(("input\0" + payload).encode("utf-8")).hexdigest()
    path = (root / row["path"]).resolve()
    if not path.is_relative_to(root) or not path.is_file():
        raise ValueError(f"Sample file must be inside the data directory: {row['path']}")
    with path.open("rb") as data:
        return hashlib.file_digest(data, "sha256").hexdigest()


def audit(root, manifest, history, require_refresh):
    root = root.resolve()
    groups = {}
    images = {}
    for old in history:
        for row, location in read_rows(old):
            check_metadata(row, location)
            if not HASH_PATTERN.fullmatch(str(row.get("sha256", ""))):
                raise ValueError(f"{location}: history requires a verified SHA-256 hash")
            track(groups, row["group"], row["split"], location, "source group")
            track(images, row["sha256"], row["split"], location, "sample input")
    historic_groups = set(groups)
    historic_inputs = set(images)

    batch_inputs = set()
    batch_paths = set()
    split_counts = Counter()
    rotation = {split: Counter() for split in sorted(SPLITS)}
    variants = Counter()
    languages = Counter()
    kinds = Counter()
    verified = []
    for row, location in read_rows(manifest):
        check_metadata(row, location)
        if "path" in row:
            path = (root / row["path"]).resolve()
            if path in batch_paths:
                raise ValueError(f"{location}: duplicate sample path")
            batch_paths.add(path)
        digest = data_digest(root, row)
        split = row["split"]
        group = row["group"]
        track(groups, group, split, location, "source group")
        track(images, digest, split, location, "sample input")
        if digest in batch_inputs:
            raise ValueError(f"{location}: duplicate sample input")
        batch_inputs.add(digest)
        split_counts[split] += 1
        variants[f'{split}/{row["variant"]}'] += 1
        languages[f'{split}/{row["lang"]}'] += 1
        kinds[f'{split}/{row["kind"]}'] += 1
        if digest in historic_inputs:
            rotation[split]["reusedInputs"] += 1
        elif group in historic_groups:
            rotation[split]["newInputsFromKnownGroups"] += 1
        else:
            rotation[split]["newInputsFromNewGroups"] += 1
        verified.append({**row, "sha256": digest})

    if not verified:
        raise ValueError("The manifest has no samples")
    if require_refresh:
        if not history:
            raise ValueError("A data refresh needs the previous verified manifests")
        for split, counts in rotation.items():
            if not counts["newInputsFromNewGroups"]:
                raise ValueError(f"{split}: refresh requires new source groups and inputs")
    return verified, {"splits": dict(split_counts), "rotation": {
        split: {key: counts[key] for key in ("reusedInputs", "newInputsFromKnownGroups", "newInputsFromNewGroups")}
        for split, counts in rotation.items()
    }, "byLanguage": dict(languages), "byVariant": dict(variants), "byKind": dict(kinds)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path, help="Dataset JSON Lines manifest")
    parser.add_argument("--root", type=Path, required=True, help="Directory containing local sample files")
    parser.add_argument("--history", action="append", default=[], type=Path, metavar="VERIFIED_JSONL")
    parser.add_argument("--require-refresh", action="store_true")
    parser.add_argument("--verified", type=Path, help="Write the verified manifest with SHA-256 input hashes")
    parser.add_argument("--summary", type=Path)
    args = parser.parse_args()
    try:
        rows, summary = audit(args.root, args.manifest, args.history, args.require_refresh)
        if args.verified:
            if args.verified.resolve() == args.manifest.resolve() or any(
                args.verified.resolve() == path.resolve() for path in args.history
            ):
                raise ValueError("Write the verified manifest to a new path")
            args.verified.write_text(
                "".join(json.dumps(row, ensure_ascii=False) + "\n" for row in rows), encoding="utf-8"
            )
        output = json.dumps(summary, ensure_ascii=False, indent=2) + "\n"
        if args.summary:
            args.summary.write_text(output, encoding="utf-8")
        print(output, end="")
    except (OSError, ValueError) as error:
        print(error, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
