"""Admit only screened assertions that pass twice on their own cutoff."""

import argparse
from collections import Counter
import json
from pathlib import Path

from execute import admissible, run
from generate import TARGETS, digest


def screen(row):
    if row["status"] != "completed" or not isinstance(row["answer"], dict):
        return "incomplete", ""
    code = row["answer"].get("code")
    if not isinstance(code, str):
        return "invalid", ""
    return admissible(code), code


def build(repos, answers, audit):
    if digest(answers) != audit["answers"]:
        raise ValueError("Answers differ from the audit")
    rows = {r["id"]: screen(r) for r in json.loads(answers)}
    expected = {f"chronology/{name}/{pr}/{arm}/{i}" for name, target in TARGETS.items()
                for pr in target["symbols"] for arm in ("history", "none") for i in (1, 2, 3)}
    if set(rows) != expected:
        raise ValueError("Missing or unexpected assignment")
    outcome = {key: value[0] for key, value in rows.items()}
    accepted = {}
    for project, target in TARGETS.items():
        cases = {key: code for key, (status, code) in rows.items()
                 if key.split("/")[1] == project and status == "ready"}
        first = run(repos[project], project, target["revision"], cases)
        second = run(repos[project], project, target["revision"], cases)
        for key, code in cases.items():
            if first[key] != second[key]:
                outcome[key] = "unstable"
            else:
                outcome[key] = first[key]
            if outcome[key] == "pass":
                accepted[key] = code
        print(project, Counter(v for k, v in outcome.items() if k.split("/")[1] == project))
    return dict(targets=TARGETS, audit=audit, outcomes=outcome, tests=accepted)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("click", type=Path)
    p.add_argument("jinja", type=Path)
    p.add_argument("folder", type=Path)
    p.add_argument("inspected_sha")
    p.add_argument("suite", type=Path)
    args = p.parse_args()
    answers = (args.folder / "chronology-answers.json").read_bytes()
    if digest(answers) != args.inspected_sha:
        p.error("Review the generated scripts before providing their exact SHA-256")
    suite = build(vars(args), answers, json.loads((args.folder / "audit.json").read_text()))
    data = (json.dumps(suite, ensure_ascii=True, sort_keys=True, indent=2) + "\n").encode()
    with args.suite.open("xb") as output:
        output.write(data)
    print("Frozen suite", len(suite["tests"]), digest(data))
