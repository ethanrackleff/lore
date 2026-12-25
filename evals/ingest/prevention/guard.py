"""Run one screened, historically demonstrated regression test per source decision."""

import argparse
from pathlib import Path

from plan import ARMS, HERE, git, load
from report import credited
from study import read_suite, run


def choose(keys, project, arm, pr=None, every=False):
    selected = []
    seen = set()
    for key in sorted(keys):
        _, name, number, condition, _ = key.split("/")
        if name != project or condition != arm or pr is not None and str(pr) != number:
            continue
        if every or number not in seen:
            selected.append(key)
        seen.add(number)
    return selected


def guards(project, arm, pr=None, every=False):
    evidence = load(HERE / "results.json")
    frozen = read_suite(HERE / "suite.json", evidence["suite"])
    claims = credited(evidence["history"], load(HERE / "adjudication.json"))
    if claims != set(evidence["verified"]):
        raise ValueError("Published guard list disagrees with historical checks")
    ids = choose(claims, project, arm, pr, every)
    return {k: frozen["tests"][k]["code"] for k in ids}


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("project", choices=("attrs", "more"))
    p.add_argument("repo", type=Path)
    p.add_argument("revision")
    p.add_argument("--arm", choices=ARMS, default="both")
    p.add_argument("--decision", type=int)
    p.add_argument("--all-verified", action="store_true")
    args = p.parse_args()
    tests = guards(args.project, args.arm, args.decision, args.all_verified)
    if not tests:
        p.error("No historically verified tests for this selection")
    sha = git(args.repo, "rev-parse", "--verify", "--end-of-options", args.revision + "^{commit}")
    decisions = {str(r["pr"]): r for r in load(HERE / (args.project + ".json"))}
    results = run(args.repo, args.project, sha, tests)
    failed = {key: state for key, state in results.items() if state != "pass"}
    for key, state in failed.items():
        row = decisions[key.split("/")[2]]
        print(key, state, row["api"], row["decision"])
    print(f"{sha}  {len(results)-len(failed)}/{len(results)} passed")
    raise SystemExit(int(bool(failed)))
