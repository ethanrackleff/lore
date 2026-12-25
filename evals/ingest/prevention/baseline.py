"""Run each later release's original tests separately from generated assertions."""

import argparse
from pathlib import Path

from original import run
from plan import load, save
from study import read_suite, tags


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("project", choices=["attrs", "more"])
    p.add_argument("repo", type=Path)
    p.add_argument("suite", type=Path)
    p.add_argument("digest")
    p.add_argument("destination", type=Path)
    args = p.parse_args()
    read_suite(args.suite, args.digest)
    args.destination.mkdir(parents=True, exist_ok=True)
    for tag, sha in tags(args.repo, args.project):
        path = args.destination / f"{args.project}-{tag}.json"
        if path.exists():
            if load(path)["revision"] != sha:
                raise ValueError("Changed control revision")
            continue
        try:
            result = run(args.repo, args.project, sha)
        except RuntimeError as error:
            print(tag, str(error)[-620:], flush=True)
            continue
        save(path, dict(tag=tag, **result))
        print(tag, result["passed"], result["failed"], result["errors"], flush=True)
