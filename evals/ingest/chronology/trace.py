"""Verify each flagged behavior against the change and its actual first parent."""

import argparse
import json
from pathlib import Path

from execute import run
from generate import git
from replay import read_suite, store


def trace(repo, project, suite, revision, tag, keys):
    rev = git(repo, "rev-parse", revision + "^{commit}")
    parent = git(repo, "rev-parse", rev + "^")
    if tag not in git(repo, "tag", "--contains", rev).splitlines():
        raise ValueError("Suspect commit is absent from release")
    tests = {k: suite["tests"][k] for k in keys}
    before = run(repo, project, parent, tests)
    after = run(repo, project, rev, tests)
    return dict(project=project, revision=rev, parent=parent, released=tag, before=before, after=after)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("click", type=Path)
    p.add_argument("jinja", type=Path)
    p.add_argument("suite", type=Path)
    p.add_argument("digest")
    p.add_argument("folder", type=Path)
    p.add_argument("candidates", type=Path)
    p.add_argument("output", type=Path)
    args = p.parse_args()
    frozen = read_suite(args.suite, args.digest)
    rows = []
    for name, rev, tag, prs in json.loads(args.candidates.read_text()):
        release = json.loads((args.folder / f"{name}-{tag}.json").read_text())
        keys = [key for key, status in release["results"].items()
                if status in ("assertion", "exception") and int(key.split("/")[2]) in prs]
        if not keys or release["suite"] != args.digest:
            raise ValueError("No matching failure")
        row = trace(getattr(args, name), name, frozen, rev, tag, keys)
        print(name, rev, list(row["before"].values()), list(row["after"].values()))
        rows.append(row)
    store(args.output, rows)
