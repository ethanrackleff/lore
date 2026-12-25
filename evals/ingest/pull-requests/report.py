"""Summarize paired PR checks without counting a continuing failure as a new one."""

import argparse
from collections import Counter
from pathlib import Path

from prepare import ARMS, CUT, HERE, canonical, inventory, load, save
from check import FROZEN
from freeze import verify
from replay import revisions, scripts, stages, validate


def change(before, after):
    return sorted(after.keys() - before.keys())


def status(record):
    if record.get("collection_error"):
        return "collection_error"
    if (record["passed"] < 1 or bool(record["failed"] or record["errors"] or record["xpassed"])
            != bool(record["returncode"])):
        raise ValueError("Contradictory upstream result")
    return "failed" if record["returncode"] else "passed"


def compare(panel, suite, snapshots, upstream, overlap, witnesses):
    verify(suite, FROZEN)
    if canonical(panel) != "684b686b12c3394b6d6a745b97cd3aa052433f48d01a70a77a09a3a0308e9a57":
        raise ValueError("Unexpected panel")
    expected = revisions(panel)
    if set(snapshots) != {rev for _, rev in expected}:
        raise ValueError("Missing or extraneous snapshots")
    groups = {p: scripts(suite, p) for p in CUT}
    for project, rev in expected:
        validate(snapshots[rev], project, rev, groups[project], FROZEN)
    totals = {}
    changes = {}
    notes = inventory()
    for project, item, stage, row in stages(panel):
        key = f"{project}/{item['number']}/{stage}"
        before, after = (snapshots[row[k]]["failures"] for k in ("base", "revision"))
        original = upstream[row["revision"]]
        if original["project"] != project or original["revision"] != row["revision"]:
            raise ValueError("Incorrect control revision")
        record = totals.setdefault(project + "/" + stage, Counter())
        record["changes"] += 1
        record["upstream_" + status(original)] += 1
        for level, decisions in overlap[key].items():
            if not set(decisions) <= notes.keys():
                raise ValueError("Unknown decision")
            record[level] += int(bool(decisions))
        new = change(before, after)
        if new:
            changes[key] = new
        for arm in ARMS:
            eligible = {k for k in groups[project] if k.split("/")[3] == arm}
            matches = {"/".join(k.split("/")[1:3]) for k in eligible}
            record[arm + "_target_changed"] += int(bool(matches.intersection(overlap[key]["symbols"])))
            record[arm + "_checks"] += len(eligible)
            record[arm + "_alerts"] += len(eligible.intersection(new))
            record[arm + "_changes_flagged"] += int(bool(eligible.intersection(new)))
    if len(overlap) != 200 or len(upstream) != 200:
        raise ValueError("Incomplete comparisons")
    examples = load(HERE / "examples.json")
    expected_cases = {(p, row["number"]): row for p, rows in examples.items() for row in rows}
    if len(witnesses) != 4 or {(r["project"], r["number"]) for r in witnesses} != set(expected_cases):
        raise ValueError("Independent cases missing")
    checks = []
    for case in witnesses:
        name, number = case["project"], case["number"]
        row, = [r for r in panel[name]["prs"] if r["number"] == number]
        ids, states = case["revisions"], case["states"]
        if (ids["base"] != row["base"] or ids["integration"] != row["revision"]
                or ids["repair"] != expected_cases[name, number]["fix"]
                or states["base"] != "pass" or states["repair"] != "pass"
                or any(states[k] not in ("assertion", "exception") for k in ("before_repair", "integration"))):
            raise ValueError("Independent control did not reproduce the failure")
        checks.append(dict(project=name, number=number, upstream=status(upstream[row["revision"]]),
                           alerted=changes.get(f"{name}/{number}/merge", [])))
    return dict(totals=totals, transitions=changes, cases=checks,
                executions=sum(r["count"] for r in snapshots.values()),
                upstream_passes=sum(r.get("passed", 0) for r in upstream.values()),
                admissions={arm: dict(Counter(v for k, v in suite["outcomes"].items() if k.split("/")[3] == arm))
                            for arm in ARMS})


def report(folder):
    panel = load(HERE / "cohort.json")
    suite = load(HERE / "suite.json")
    snapshots = {rev: load(folder / "snapshots" / f"{p}-{rev}.json") for p, rev in revisions(panel)}
    upstream = {}
    for project, _, _, row in stages(panel):
        rev = row["revision"]
        record = load(folder / "upstream" / f"{project}-{rev}.json")
        upstream[rev] = {k: v for k, v in record.items() if k not in ("skip_reasons", "failure_reasons")}
    data = dict(snapshots=snapshots, upstream=upstream, overlap=load(folder / "overlap.json"),
                witnesses=load(folder / "witness.json"))
    return dict(data, summary=compare(panel, suite, **data))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("folder", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    results = report(args.folder)
    save(args.destination, results)
    print(results["summary"])
