"""Run frozen tests on a local upstream revision without model or vault access."""

import argparse
from collections import Counter
import json
from pathlib import Path

from execute import run
from generate import HERE, git
from replay import read_suite, tests_for


def select(suite, project, arm=None, decision=None):
    selected = {}
    for key, code in tests_for(suite, project).items():
        _, _, pr, group, _ = key.split("/")
        if arm and group != arm or decision and str(decision) != pr:
            continue
        selected[key] = code
    return selected


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("project", choices=("click", "jinja"))
    p.add_argument("repo", type=Path)
    p.add_argument("revision")
    p.add_argument("--arm", choices=("none", "history"))
    p.add_argument("--decision", type=int)
    args = p.parse_args()
    expected = json.loads((HERE / "results.json").read_text())["suite"]
    cases = select(read_suite(HERE / "suite.json", expected), args.project, args.arm, args.decision)
    if not cases:
        p.error("No admitted test for this selection")
    revision = git(args.repo, "rev-parse", "--verify", "--end-of-options", args.revision + "^{commit}")
    outcomes = run(args.repo, args.project, revision, cases)
    print(revision, dict(Counter(outcomes.values())))
    for key, status in outcomes.items():
        if status != "pass":
            print(key, status)
    raise SystemExit(int(set(outcomes.values()) != {"pass"}))
