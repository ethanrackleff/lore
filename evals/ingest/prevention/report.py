"""Reduce independent test executions to one coverage outcome per past fix."""

import argparse
from collections import Counter
from pathlib import Path

from plan import ARMS, CUT, HERE, load, save
from study import read_suite, select, tags


def credited(history, review):
    candidates = set()
    for label, row in history.items():
        if row["before"].keys() != row["after"].keys():
            raise ValueError(f"Missing historical outcome for {label}")
        hits = {k for k, v in row["before"].items()
                if v in {"assertion", "exception"} and row["after"][k] == "pass"}
        if hits != set(row["candidates"]):
            raise ValueError("Inconsistent historical candidates")
        candidates.update(hits)
    if len(candidates) != review["agreed"] or not set(review["excluded"]) <= candidates:
        raise ValueError("Review does not match candidates")
    return candidates - set(review["excluded"])


def score(suite, history, review, releases):
    claims = credited(history, review)
    fresh = [r for r in releases if r["project"] != "click" and r["tag"] != CUT[r["project"]][0]]
    changed = {k for r in fresh for k in r["failures"]}
    by_arm, covered = {}, {}
    for arm in ARMS:
        def use(key):
            _, project, _, condition, _ = key.split("/")
            return project != "click" and condition == arm
        admission = Counter(v for k, v in suite["outcomes"].items() if use(k))
        keys = sorted(k for k in claims if use(k))
        areas = {"/".join(k.split("/")[1:3]) for k in keys}
        covered[arm] = areas
        by_arm[arm] = dict(admission=dict(admission), detections=len(keys), decisions=len(areas),
                           projects=dict(Counter(key.split("/")[0] for key in areas)),
                           changed_tests=sum(map(use, changed)), changed_validated=len(changed.intersection(keys)),
                           alerts=sum(sum(map(use, r["failures"])) for r in fresh))
    contrasts = {}
    for left, right in [("plain", "memory"), ("behavior", "both"), ("memory", "both")]:
        wins = covered[right] - covered[left]
        losses = covered[left] - covered[right]
        contrasts[f"{left}_to_{right}"] = dict(gained=sorted(wins), lost=sorted(losses),
                                               tied=len(history)-len(wins)-len(losses))
    return dict(conditions=by_arm, comparisons=contrasts, verified=sorted(claims))


def report(repos, suite, folder, expected):
    history = load(folder / "history.json")
    traces = load(folder / "trace.json")
    review = load(HERE / "adjudication.json")
    releases = []
    click = {r["tag"]: r for r in load(HERE.parent / "chronology/results.json")["releases"]
             if r["project"] == "click"}
    for project in CUT:
        for tag, rev in tags(repos[project], project):
            filename = f"{project}-{tag}.json"
            row = load(folder / "releases" / filename)
            control = click[tag] if project == "click" else load(folder / "original" / filename)
            upstream = control["upstream"] if project == "click" else control
            tests = select(suite, project)
            if (control["revision"] != rev or row["revision"] != rev or row["suite"] != expected
                    or row["count"] != len(tests) or not set(row["failures"]) <= set(tests)
                    or upstream["failed"] or upstream["errors"] or upstream["passed"] < 1):
                raise ValueError("Inconsistent release data " + filename)
            row.pop("suite")
            row["upstream"] = {k: upstream[k] for k in ("python", "passed", "skipped", "xfailed", "failed", "errors")}
            releases.append(row)
    changed = {k for r in releases for k in r["failures"]}
    traced = {k for trace in traces["traces"] for k in trace["changes"]}
    if changed != traced:
        raise ValueError("Unexplained release failures")
    for project in ("more", "attrs"):
        for row in load(HERE / (project + ".json")):
            entry = history[f"{project}/{row['pr']}"]
            if (set(entry["before"]) != set(select(suite, project, row["pr"]))
                    or row["sha"] != entry["revision"]):
                raise ValueError("Incomplete historical comparison")
    return dict(suite=expected, history=history, releases=releases, **traces,
                **score(suite, history, review, releases))


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    for name in CUT:
        p.add_argument(name, type=Path)
    p.add_argument("suite", type=Path)
    p.add_argument("digest")
    p.add_argument("folder", type=Path)
    p.add_argument("output", type=Path)
    args = p.parse_args()
    data = report(vars(args), read_suite(args.suite, args.digest), args.folder, args.digest)
    save(args.output, data)
    print(data["conditions"])
