"""Check a local revision against confirmed examples or the original frozen study."""

import argparse
from pathlib import Path

from prepare import ARMS, CUT, HERE, git, load
from freeze import verify
from probe import run
from replay import scripts

FROZEN = "61a18e71a20055d7ab0e6866eca43baedd77c2a00a34786e338b1295704e3068"


def choose(project, group):
    if group == "examples":
        return {str(item["number"]): item["code"] for item in load(HERE / "examples.json")[project]}
    suite = load(HERE / "suite.json")
    verify(suite, FROZEN)
    return {k: v for k, v in scripts(suite, project).items() if k.split("/")[3] == group}


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("project", choices=CUT)
    p.add_argument("repo", type=Path)
    p.add_argument("revision")
    p.add_argument("--group", choices=["examples", *ARMS], default="examples")
    args = p.parse_args()
    sha = git(args.repo, "rev-parse", "--verify", "--end-of-options", args.revision + "^{commit}")
    tests = choose(args.project, args.group)
    states = run(args.repo, args.project, sha, tests)
    for key, state in states.items():
        if state != "pass":
            print(key, state)
    passed = sum(v == "pass" for v in states.values())
    print(sha, args.group, f"{passed}/{len(tests)} passed")
    raise SystemExit(int(passed != len(tests)))
