"""Freeze stable candidates, then compare with earlier tests and replay tagged releases."""

import argparse
from collections import Counter
from functools import partial
import json
from pathlib import Path

from prepare import ARMS, BASE, CUT, HERE, PROJECTS, inventory, load
from challenge import challenges, inject
from plan import digest, git, save
from study import admissible, read_suite, run, select

EXPECTED = "bbde2ccab2bec155f99b3265e0e28f0a0c239c720a9dd9cf7dbdd4f69e8165e5"
FAILED = {"assertion", "exception"}


def fingerprint(value):
    return digest(json.dumps(value, sort_keys=True, separators=(",", ":")).encode())


def assignments():
    return {f"gaps/{key}/{arm}/{i}" for key in inventory() for arm in ARMS for i in (1, 2, 3)}


def freeze(repos, folder, reviewed):
    answers = folder / "gaps-answers.json"
    audit = load(folder / "audit.json")
    if digest(answers.read_bytes()) != reviewed or audit["answers"] != reviewed or audit["plan"] != EXPECTED:
        raise ValueError("Verify exact requests and answers before execution")
    rows = load(answers)
    if len(rows) != 144 or {r["id"] for r in rows} != assignments():
        raise ValueError("Incomplete test assignments")
    outcomes, tests = {}, {}
    excluded = load(BASE / "screen.json")
    if not excluded.keys() <= assignments():
        raise ValueError("Unexpected screening exclusion")
    for project in PROJECTS:
        candidates = {}
        for row in rows:
            key, item = row["id"], row["answer"]
            if key.split("/")[1] != project:
                continue
            if key in excluded:
                outcomes[key] = "restricted"
            elif row["status"] != "completed" or not isinstance(item, dict):
                outcomes[key] = "incomplete"
            else:
                outcomes[key] = admissible(item.get("code"), project)
                if outcomes[key] == "ready":
                    candidates[key] = item
        scripts = {k: v["code"] for k, v in candidates.items()}
        a, b = [run(repos[project], project, CUT[project][1], scripts, 3) for _ in range(2)]
        if "error" in {*a.values(), *b.values()}:
            raise ValueError("Interpreter error")
        for key in scripts:
            outcomes[key] = a[key] if a[key] == b[key] else "unstable"
            if outcomes[key] == "pass":
                tests[key] = {k: candidates[key][k] for k in ("code", "risk", "rule")}
        print(project, Counter(v for k, v in outcomes.items() if k.split("/")[1] == project))
    return dict(audit=audit, outcomes=outcomes, tests=tests, map=fingerprint(load(BASE / "test-map.json")),
                decisions=fingerprint(inventory()))


def verify(suite, expected):
    if (fingerprint(suite) != expected or suite["decisions"] != fingerprint(inventory())
            or suite["map"] != fingerprint(load(BASE / "test-map.json"))
            or suite["audit"]["plan"] != EXPECTED or set(suite["outcomes"]) != assignments()
            or {k for k, v in suite["outcomes"].items() if v == "pass"} != set(suite["tests"])):
        raise ValueError("Changed inputs or incomplete admissions")


def measure(repos, suite, folder, python39):
    prior = read_suite(HERE / "suite.json", load(HERE / "results.json")["suite"])
    prior["tests"].update(load(BASE / "recheck.json")["prior_tests"])
    evidence = {}
    for key, fault in challenges().items():
        project, number = key.split("/")
        tests = select(suite, project, number)
        tests.update({k: v for k, v in select(prior, project, number).items()
                      if k.split("/")[3] in ("behavior", "both")})
        tests["witness"] = fault["witness"]
        transform = partial(inject, project=project, fault=fault)
        before, after = [run(repos[project], project, CUT[project][1], tests, 3,
                             transform=f, python39=python39) for f in (None, transform)]
        if before["witness"] != "pass" or after["witness"] not in FAILED:
            raise ValueError(f"Unverified fault {key}: {before['witness']} / {after['witness']}")
        if set(before.values()) - FAILED - {"pass"} or set(after.values()) - FAILED - {"pass"}:
            raise ValueError(f"Check test infrastructure {key}: {before}, {after}")
        evidence[key] = dict(clean=before, changed=after)
        print(key, Counter(after.values()), flush=True)
    save(folder / "comparison.json", dict(suite=fingerprint(suite), challenges=fingerprint(challenges()),
                                          cases=evidence))


def replay(repos, suite, folder):
    releases = []
    for row in load(HERE / "results.json")["releases"]:
        project = row["project"]
        if project not in PROJECTS or row["tag"] == CUT[project][0]:
            continue
        tag, rev = row["tag"], row["revision"]
        if (git(repos[project], "rev-parse", tag + "^{commit}") != rev or row["upstream"]["failed"]
                or row["upstream"]["errors"] or not row["upstream"]["passed"]):
            raise ValueError("Invalid historical release or upstream result")
        tests = select(suite, project)
        restored = select({"tests": load(BASE / "recheck.json")["prior_tests"]}, project)
        outcomes = run(repos[project], project, rev, {**tests, **restored}, 3)
        if set(outcomes.values()) - FAILED - {"pass"}:
            raise ValueError(f"Invalid replay at {tag}")
        if any(outcomes[k] != "pass" for k in restored):
            raise ValueError("Inspect a change to a readmitted prior check")
        failures = {k: v for k, v in outcomes.items() if v != "pass"}
        releases.append(dict(project=project, tag=tag, revision=rev, count=len(tests), failures=failures))
        print(project, tag, len(tests), len(failures), flush=True)
    save(folder / "replay.json", dict(suite=fingerprint(suite), releases=releases))


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("stage", choices=["freeze", "measure", "replay"])
    for project in PROJECTS:
        p.add_argument(project, type=Path)
    p.add_argument("folder", type=Path)
    p.add_argument("digest")
    p.add_argument("--python39", type=Path)
    args = p.parse_args()
    if args.stage == "freeze":
        frozen = freeze(vars(args), args.folder, args.digest)
        save(BASE / "suite.json", frozen)
        print(fingerprint(frozen))
    else:
        frozen = load(BASE / "suite.json")
        verify(frozen, args.digest)
        if args.stage == "measure":
            if not args.python39 or not args.python39.is_absolute():
                p.error("Supply the same absolute --python39 executable used for upstream checks")
            measure(vars(args), frozen, args.folder, args.python39)
        else:
            replay(vars(args), frozen, args.folder)
