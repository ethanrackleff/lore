"""Replay historical checks that found a gap in the original runtime suite."""

import argparse
from functools import partial
from pathlib import Path

from prepare import BASE, CUT, PROJECTS, inventory, load
from challenge import challenges, inject
from evaluate import verify
from plan import git
from recheck import previous
from score import FROZEN, earned
from study import run


def selected(project, evidence, pr=None):
    result = {}
    for key, case in evidence["cases"].items():
        name, number = key.split("/")
        if name != project or pr is not None and str(pr) != number:
            continue
        hits = earned(case, evidence["controls"][key]) or []
        options = [k for k in hits if k.split("/")[3] in ("history", "both")]
        if options:
            result[key] = min(options)
    return result


def checks(project, pr=None):
    suite = load(BASE / "suite.json")
    verify(suite, FROZEN)
    tests = {**previous()["tests"], **load(BASE / "recheck.json")["prior_tests"], **suite["tests"]}
    choices = selected(project, load(BASE / "results.json"), pr)
    return {key: tests[value]["code"] for key, value in choices.items()}


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("project", choices=PROJECTS)
    p.add_argument("repo", type=Path)
    p.add_argument("revision")
    p.add_argument("--decision", type=int)
    p.add_argument("--demonstrate", action="store_true")
    args = p.parse_args()
    project = args.project
    sha = git(args.repo, "rev-parse", "--verify", "--end-of-options", args.revision + "^{commit}")
    scripts = checks(project, args.decision)
    if not scripts:
        p.error("No demonstrated history-assisted check for this selection")
    if args.demonstrate and (args.decision is None or sha != CUT[project][1]):
        p.error("Demonstration requires --decision and the historical cutoff revision")
    states = run(args.repo, project, sha, scripts)
    for key, state in states.items():
        print(key, state, inventory()[key]["decision"])
    if set(states.values()) != {"pass"}:
        raise SystemExit(1)
    if args.demonstrate:
        key, = scripts
        transform = partial(inject, project=project, fault=challenges()[key])
        changed = run(args.repo, project, sha, scripts, transform=transform)[key]
        print("Simulated change:", challenges()[key]["risk"])
        print("Observed result:", changed)
        raise SystemExit(0 if changed in {"assertion", "exception"} else 1)
