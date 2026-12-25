"""Replay one independent refactoring fault at a time in a disposable tree."""

import argparse
from functools import partial
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor

from prepare import BASE, CUT, PROJECTS, inventory, load
from plan import digest, save
import original


def inject(root, project, fault):
    name = fault["file"]
    path = (root / name).resolve()
    prefix = "src/attr" if project == "attrs" else "more_itertools"
    if not path.is_relative_to((root / prefix).resolve()) or path.suffix != ".py":
        raise ValueError("Expected a library source file")
    source = path.read_text()
    old, new = fault["old"], fault["new"]
    if not old or old == new or source.count(old) != 1:
        raise ValueError("Expected exactly one changed occurrence")
    changed = source.replace(old, new)
    compile(changed, name, "exec")
    path.write_text(changed)


def challenges():
    rows = load(BASE / "challenges.json")
    if rows.keys() != inventory().keys():
        raise ValueError("Expected one independent challenge per decision")
    return rows


def controls(repos, destination):
    faults = challenges()
    destination.mkdir(exist_ok=True, parents=True)

    def check(key):
        project = key.split("/")[0]
        row = faults.get(key)
        transform = partial(inject, project=project, fault=row) if row else None
        record = original.run(repos[project], project, CUT[project][1], transform=transform)
        record["challenge_hash"] = digest((BASE / "challenges.json").read_bytes())
        save(destination / (key.replace("/", "-") + ".json"), record)
        print(key, record["passed"], record["failed"], record["errors"], flush=True)

    with ThreadPoolExecutor(max_workers=2) as pool:
        list(pool.map(check, [*PROJECTS, *faults]))


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    for project in PROJECTS:
        p.add_argument(project, type=Path)
    p.add_argument("destination", type=Path)
    args = p.parse_args()
    controls(vars(args), args.destination)
