"""Estimate opportunity by matching changed files and source symbols to the frozen inputs."""

import ast
from functools import lru_cache
import subprocess
import warnings

from prepare import HERE, inventory, load, parser, save
from replay import stages


def symbol(text, name):
    if not text:
        return None
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", SyntaxWarning)
        node = ast.parse(text)
    for part in name.split("."):
        children = [n for n in node.body if getattr(n, "name", None) == part]
        if not children:
            return None
        node = children[-1]
    return ast.dump(node, include_attributes=False)


@lru_cache(maxsize=256)
def source(repo, revision, name):
    for path in (name, "src/" + name):
        proc = subprocess.run(["git", "-C", str(repo), "show", revision + ":" + path],
                              stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        if proc.returncode == 0:
            return proc.stdout.decode()
    return None


def overlap(repos, panel):
    rows = {}
    notes = inventory()
    for project, item, stage, state in stages(panel):
        paths = {p.removeprefix("src/") for p in state["files"]}
        matched = [key for key, row in notes.items() if row["file"] in paths]
        changed = []
        for key in matched:
            ref = notes[key]
            left, right = [source(repos[project], state[label], ref["file"]) for label in ("base", "revision")]
            if symbol(left, ref["symbol"]) != symbol(right, ref["symbol"]):
                changed.append(key)
        rows[f"{project}/{item['number']}/{stage}"] = dict(files=matched, symbols=changed)
    return rows


if __name__ == "__main__":
    args = parser().parse_args()
    save(args.output, overlap(vars(args), load(HERE / "cohort.json")))
