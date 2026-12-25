"""Recheck both historical cohorts after correcting module name resolution."""

import argparse
from pathlib import Path

from prepare import BASE, CUT, HERE, PROJECTS, inventory, load
from plan import digest, git, save
from study import read_suite, run
from evaluate import FAILED, fingerprint


def previous():
    return read_suite(HERE / "suite.json", load(HERE / "results.json")["suite"])


def recover(repos, answers):
    prior = previous()
    if digest(answers.read_bytes()) != prior["audit"]["answers"]:
        raise ValueError("Unexpected prior answers")
    rows = {row["id"]: row["answer"] for row in load(answers)}
    recovered = {}
    for project in PROJECTS:
        scripts = {k: rows[k]["code"] for k, v in prior["outcomes"].items()
                   if k.split("/")[1] == project and v in FAILED | {"pass"}}
        first, second = [run(repos[project], project, CUT[project][1], scripts, 3) for _ in range(2)]
        for key in scripts:
            if first[key] != second[key] or first[key] not in FAILED | {"pass"}:
                raise ValueError(f"Unstable recheck {key}")
            if prior["outcomes"][key] == "pass" and first[key] != "pass":
                raise ValueError(f"Lost admission {key}")
            if prior["outcomes"][key] != "pass" and first[key] == "pass":
                recovered[key] = {"code": scripts[key]}
    return recovered


def original_fixes(repos, recovered):
    results = {}
    for key, row in inventory().items():
        project = key.split("/")[0]
        scripts = {k: v["code"] for k, v in recovered.items() if k.startswith("prevention/" + key + "/")}
        if scripts:
            repo, sha = repos[project], row["sha"]
            parent = git(repo, "rev-parse", sha + "^")
            results[key] = dict(parent=parent, revision=sha, before=run(repo, project, parent, scripts),
                                after=run(repo, project, sha, scripts))
    return results


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    for project in PROJECTS:
        p.add_argument(project, type=Path)
    p.add_argument("prior_answers", type=Path)
    p.add_argument("initial_suite", type=Path)
    args = p.parse_args()
    first = load(args.initial_suite)
    if fingerprint(first) != "947dda3b627756a25d4bff3648e54486cf1f84cd0e3c5453e1c64508c3987584":
        raise ValueError("Wrong initial suite")
    fixed = load(BASE / "suite.json")
    if not first["tests"].items() <= fixed["tests"].items():
        raise ValueError("Existing admission changed")
    changes = {k: v for k, v in first["outcomes"].items() if fixed["outcomes"][k] != v}
    restored = recover(vars(args), args.prior_answers)
    audit = dict(initial=fingerprint(first), corrected=fingerprint(fixed), first_outcomes=changes,
                 prior_tests=restored, original_fixes=original_fixes(vars(args), restored))
    save(BASE / "recheck.json", audit)
    print(changes, list(restored), audit["original_fixes"])
