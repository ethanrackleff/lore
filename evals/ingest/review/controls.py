"""Verify the selected test modules before accepting benchmark inputs."""

import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from grade import load, save
from suites import suite


def validate(case, base, fixed):
    active = {k for k, status in base.items() if status in {"pass", "failure"}}
    if (base.keys() != fixed.keys() or "failure" not in base.values()
            or "error" in base.values() or not active
            or any(v != ("pass" if k in active else "skipped") for k, v in fixed.items())):
        raise ValueError("Upstream control mismatch on " + case["id"])
    return {"base": base, "fix": fixed}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("click", type=Path)
    parser.add_argument("jinja", type=Path)
    parser.add_argument("folder", type=Path)
    args = parser.parse_args()

    def control(c):
        repo = getattr(args, c["repo"])
        return c["id"], validate(c, suite(repo, c, base=True), suite(repo, c))

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = dict(pool.map(control, load(args.folder, "frozen")))
    save(args.folder, "controls", results)
    for name in ("base", "fix"):
        print(name, Counter(v for r in results.values() for v in r[name].values()))
