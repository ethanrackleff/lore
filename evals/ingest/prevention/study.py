"""Lock the generated tests, then evaluate historical recurrence and later releases separately."""

import argparse
from collections import Counter
from pathlib import Path
import re
import sys

from plan import ARMS, CUT, HERE, digest, git, load, save

sys.path.insert(0, str(HERE.parent / "chronology"))
try:
    from execute import admissible, run
finally:
    sys.path.pop(0)


def select(suite, project, pr=None):
    return {key: value["code"] for key, value in suite["tests"].items()
            if key.split("/")[1] == project and (pr is None or key.split("/")[2] == str(pr))}


def lock(repos, folder, reviewed):
    answers = folder / "prevention-answers.json"
    audit = load(folder / "audit.json")
    if digest(answers.read_bytes()) != reviewed or audit["answers"] != reviewed:
        raise ValueError("Inspect the exact generated scripts before running")
    records = load(answers)
    if len(records) != 360 or len({r["id"] for r in records}) != 360:
        raise ValueError("Duplicate or missing assignment")
    groups = {name: {} for name in CUT}
    exclusions = load(HERE / "screen.json")
    outcomes, tests = {}, {}
    for row in records:
        key, answer = row["id"], row.get("answer")
        project = key.split("/")[1]
        if key in exclusions:
            outcomes[key] = "restricted"
            continue
        if row["status"] != "completed" or not isinstance(answer, dict):
            outcomes[key] = "incomplete"
            continue
        value = answer.get("code")
        status = admissible(value, project)
        outcomes[key] = status
        if status == "ready":
            groups[project][key] = value
    for project, scripts in groups.items():
        rev = CUT[project][1]
        first, second = [run(repos[project], project, rev, scripts, 3) for _ in range(2)]
        if "error" in {*first.values(), *second.values()}:
            raise ValueError("Cutoff interpreter error")
        for k, code in scripts.items():
            outcomes[k] = first[k] if first[k] == second[k] else "unstable"
            if outcomes[k] == "pass":
                tests[k] = {"code": code}
        print(project, Counter(v for k, v in outcomes.items() if k.split("/")[1] == project), flush=True)
    return dict(audit=audit, outcomes=outcomes, tests=tests, cutoffs=CUT,
                decisions={p: digest((HERE / (p + ".json")).read_bytes()) for p in ("attrs", "more")})


def read_suite(path, expected):
    if digest(path.read_bytes()) != expected:
        raise ValueError("Suite modified")
    data = load(path)
    if set(data["tests"]) != {k for k, v in data["outcomes"].items() if v == "pass"}:
        raise ValueError("Admission mismatch")
    for key, sha in data["decisions"].items():
        if digest((HERE / (key + ".json")).read_bytes()) != sha:
            raise ValueError("Source decision changed")
    return data


def historical(repos, suite):
    result = {}
    for project in ("attrs", "more"):
        for row in load(HERE / (project + ".json")):
            scripts = select(suite, project, row["pr"])
            rev = row["sha"]
            parent = git(repos[project], "rev-parse", rev + "^")
            before = run(repos[project], project, parent, scripts, 3)
            after = run(repos[project], project, rev, scripts, 3)
            ids = [k for k in scripts if after[k] == "pass" and before[k] in ("assertion", "exception")]
            print(project, row["pr"], len(scripts), len(ids), flush=True)
            result[f"{project}/{row['pr']}"] = dict(before=before, after=after, parent=parent,
                                                   revision=rev, candidates=ids)
    return result


def tags(repo, project):
    base, cutoff = CUT[project]
    start = tuple(map(int, base.lstrip("v").split(".")))
    rows = []
    for name in git(repo, "tag", "--contains", cutoff).splitlines():
        if not re.fullmatch(r"v?\d+\.\d+\.\d+", name):
            continue
        version = tuple(map(int, name.lstrip("v").split(".")))
        if version >= start:
            rows.append((version, name, git(repo, "rev-parse", name + "^{commit}")))
    rows.sort()
    if rows[0][2] != cutoff:
        raise ValueError("Cutoff not first")
    return [(t, r) for _, t, r in rows]


def replay(repos, suite, folder):
    folder.mkdir(exist_ok=True, parents=True)
    for project in CUT:
        scripts = select(suite, project)
        for tag, rev in tags(repos[project], project):
            path = folder / f"{project}-{tag}.json"
            if path.exists():
                data = load(path)
                if data["revision"] != rev or data["suite"] != repos["digest"]:
                    raise ValueError("Stale checkpoint")
                continue
            result = run(repos[project], project, rev, scripts, 3)
            print(project, tag, Counter(result.values()), flush=True)
            if set(result.values()) - {"pass", "exception", "assertion"}:
                raise ValueError("Review infrastructure failure")
            if tag == CUT[project][0] and set(result.values()) != {"pass"}:
                raise ValueError("Unstable cutoff")
            failures = {k: v for k, v in result.items() if v != "pass"}
            save(path, dict(project=project, tag=tag, revision=rev, suite=repos["digest"],
                            count=len(scripts), failures=failures))


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("stage", choices=["lock", "history", "replay"])
    for proj in CUT:
        p.add_argument(proj, type=Path)
    p.add_argument("folder", type=Path)
    p.add_argument("digest")
    p.add_argument("destination", type=Path)
    args = p.parse_args()
    if args.stage == "lock":
        save(args.destination, lock(vars(args), args.folder, args.digest))
        print(digest(args.destination.read_bytes()))
    else:
        frozen = read_suite(args.folder, args.digest)
        if args.stage == "history":
            save(args.destination, historical(vars(args), frozen))
        else:
            replay(vars(args), frozen, args.destination)
