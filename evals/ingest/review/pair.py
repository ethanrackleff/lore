"""Pair the reference patch with the first independently reproducible defect."""

import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
from pathlib import Path

from grade import evaluate_checks, load, original, patch, replacement, reviewed, save


def choose(statuses):
    for status in ("survived", "caught"):
        if status in statuses:
            return statuses.index(status) + 1
    return None


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("click", type=Path)
    parser.add_argument("jinja", type=Path)
    parser.add_argument("directory", type=Path)
    parser.add_argument("wave", choices=["pilot", "extension"])
    parser.add_argument("round", type=int, choices=(1, 2, 3))
    parser.add_argument("digests", nargs="+")
    args = parser.parse_args()
    folder, wave = args.directory, args.wave
    cases = {c["id"]: c for c in load(folder, "frozen") if c["wave"] == wave}
    series = {key: [] for key in cases}
    variants = {}
    if len(args.digests) != args.round + 1:
        parser.error("Pass the reviewed check digest followed by each variant digest")
    checks = reviewed(folder, wave + "-check", args.digests[0])
    for index, digest in enumerate(args.digests[1:], 1):
        name = f"{wave}-variant-{index}"
        rows = reviewed(folder, name, digest)
        scores = load(folder, name + "-grades")
        for row in rows:
            key = row["id"].split("/")[0]
            variants[key, index] = row["answer"]
            series[key].append(scores[key]["status"])
    retries = {k: args.round + 1 for k, v in series.items() if "survived" not in v}
    if args.round < 3 and retries:
        save(folder, wave + "-attempt" + str(args.round + 1), retries)
        print("Next round", len(retries))
        return

    def pair(key):
        c = cases[key]
        repo = getattr(args, c["repo"])
        choice = choose(series[key])
        patches, labels = [], {}
        variant_grades = {}
        for label in ("reference", "variant"):
            if label == "variant" and not choice:
                continue
            if label == "reference":
                source = original(repo, c)
            else:
                source = replacement(repo, c, variants[key, choice])
                assert source is not None
                batch = [r for r in checks if r["id"].startswith(key + "/")]
                variant_grades = evaluate_checks(repo, c, batch, source)
            diff = patch(repo, c, source)
            token = hashlib.sha256(diff.encode()).hexdigest()[:16]
            labels[token] = label
            patches.append({"key": token, "diff": diff})
        assert len(patches) == len(labels)
        return key, patches, dict(labels=labels, choice=choice, attempts=series[key],
                                  grades=variant_grades)

    with ThreadPoolExecutor(max_workers=3) as pool:
        pairs = list(pool.map(pair, cases))
    save(folder, wave + "-pairs", {k: p for k, p, _ in pairs})
    save(folder, wave + "-truth", {k: t for k, _, t in pairs})
    print({k: t["choice"] for k, _, t in pairs})


if __name__ == "__main__":
    main()
