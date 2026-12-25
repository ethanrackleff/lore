"""Count added protection by mistake, keeping real releases separate."""

import argparse
from collections import Counter
from pathlib import Path

from prepare import ARMS, BASE, CUT, HERE, PROJECTS, inventory, load
from challenge import challenges
from evaluate import FAILED, fingerprint, verify
from plan import digest, save
from recheck import previous

GROUPS = ("behavior", "both", *ARMS)
FROZEN = "f49a6c2282cec1169d455d3593354a7b7120a8f7c7726bce76b2b2341d3e4c2a"
CHALLENGES = "af9ef799111725008f66037ea9976ad1da1a938d839226bcb7ed9bd86393f5e1"


def earned(row, upstream):
    before, after = row["clean"], row["changed"]
    if (before.keys() != after.keys() or before.get("witness") != "pass"
            or after.get("witness") not in FAILED):
        raise ValueError("Fault lacks an independent failing example")
    if upstream["errors"]:
        raise ValueError("Investigate upstream error")
    if upstream["failed"] or upstream["xpassed"]:
        return None
    return sorted(k for k, status in after.items()
                  if k != "witness" and status in FAILED and before[k] == "pass")


def reduce_cases(cases, controls, exclude=()):
    eligible = {}
    for key, row in cases.items():
        hits = earned(row, controls[key])
        if hits is not None:
            eligible[key] = [k for k in hits if k not in exclude]
    groups = {arm: sorted(k for k, hits in eligible.items() if any(
        t.split("/")[3] == arm for t in hits)) for arm in GROUPS}
    seen = {arm: set(keys) for arm, keys in groups.items()}
    paired = {}
    for first, second in (("tests", "history"), ("behavior", "both"), ("both", "history")):
        paired[first + "_to_" + second] = dict(gained=sorted(seen[second] - seen[first]),
                                               lost=sorted(seen[first] - seen[second]),
                                               shared=sorted(seen[first] & seen[second]))
    return dict(eligible=len(eligible), hits=eligible, covered=groups, paired=paired)


def summary(suite, cases, controls, releases, recheck):
    verify(suite, FROZEN)
    if set(cases) != set(inventory()) or set(controls) != set(cases) | set(PROJECTS):
        raise ValueError("Missing upstream comparison")
    prior = previous()
    prior["tests"].update(recheck["prior_tests"])
    ids = {k for k in prior["tests"] if k.split("/")[3] in GROUPS and k.split("/")[1] in PROJECTS}
    ids.update(suite["tests"])
    for key, record in controls.items():
        project = key.split("/")[0]
        ref = controls[project]
        if (record["revision"] != CUT[project][1] or record["project"] != project
                or record["challenge_hash"] != CHALLENGES or ref["returncode"] or not ref["passed"]
                or record["python"] != ref["python"] or record["skipped"] != ref["skipped"]
                or record["xfailed"] != ref["xfailed"] or record["passed"] + record["failed"] != ref["passed"]):
            raise ValueError(f"Invalid control at {key}")
        if key in cases:
            expected = {k for k in ids if "/".join(k.split("/")[1:3]) == key}
            if set(cases[key]["clean"]) != expected | {"witness"}:
                raise ValueError(f"Missing generated test at {key}")
    prior_releases = [(r["project"], r["tag"], r["revision"]) for r in load(HERE / "results.json")["releases"]
                      if r["project"] in PROJECTS and r["tag"] != CUT[r["project"]][0]]
    if [(r["project"], r["tag"], r["revision"]) for r in releases] != prior_releases:
        raise ValueError("Different release set")
    for row in releases:
        keys = {k for k in suite["tests"] if k.split("/")[1] == row["project"]}
        if row["count"] != len(keys) or not row["failures"].keys() <= keys:
            raise ValueError("Incomplete replay")
    initial = set(recheck["first_outcomes"]) | set(recheck["prior_tests"])
    return dict(corrected=reduce_cases(cases, controls), initial=reduce_cases(cases, controls, initial),
                admissions={arm: dict(Counter(v for k, v in suite["outcomes"].items()
                                              if k.split("/")[3] == arm)) for arm in ARMS},
                failed_clean=sorted(k for row in cases.values() for k, v in row["clean"].items() if v != "pass"),
                later_runs=sum(r["count"] for r in releases),
                alerts=dict(Counter(k for r in releases for k in r["failures"])))


def report(folder):
    suite = load(BASE / "suite.json")
    comparison = load(folder / "comparison.json")
    replay = load(folder / "replay.json")
    if (comparison["suite"] != FROZEN or replay["suite"] != FROZEN
            or digest((BASE / "challenges.json").read_bytes()) != CHALLENGES
            or comparison["challenges"] != fingerprint(challenges())):
        raise ValueError("Mismatched suite or challenges")
    controls = {key: load(folder / "controls" / (key.replace("/", "-") + ".json"))
                for key in [*PROJECTS, *inventory()]}
    results = dict(cases=comparison["cases"], controls=controls, releases=replay["releases"])
    results["summary"] = summary(suite, **results, recheck=load(BASE / "recheck.json"))
    return results


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("folder", type=Path)
    p.add_argument("destination", type=Path)
    args = p.parse_args()
    result = report(args.folder)
    save(args.destination, result)
    print(result["summary"])
