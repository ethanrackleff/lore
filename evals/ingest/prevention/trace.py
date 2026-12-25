"""Verify failure boundaries and separate genuine regressions from intended changes."""

import argparse
from pathlib import Path

from plan import CUT, HERE, git, load, save
from study import read_suite, run, select

CLICK = "prevention/click/1301/both/1"
CHANGES = [
    ("attrs", 684, "ee3ecb1", "22.2.0", "alias equality"),
    ("attrs", 684, "862696a", "26.1.0", "automatic alias update"),
    ("more", 488, "8089263", "v11.0.0", "unhashable support removed"),
    ("more", 509, "ce676d2", "v11.2.0", "empty split result corrected"),
    ("click", 1301, "987c2e4", "8.1.7", "original paired flag fix"),
    ("click", 1301, "9caedb9", "8.2.2", "omitted boolean flag becomes false"),
    ("click", 1301, "b64ea07", "8.3.0", "omission restored"),
    ("click", 1587, "a09c1c6", "8.4.0", "prompt message changed"),
    ("click", 1587, "61bdc2a", "8.4.0", "prompt redaction changed"),
]


def verify(repos, suite):
    controls = []
    for group, examples in load(HERE / "holdouts.json").items():
        project = group.split("-")[0]
        repo = repos[project]
        for case in examples:
            grades = {}
            for tag in [CUT[project][0], case["before"], case["bad"], case["fixed"]]:
                rev = git(repo, "rev-parse", tag + "^{commit}")
                grades[tag] = run(repo, project, rev, {"example": case["code"]})["example"]
            if (grades[case["bad"]] not in ("exception", "assertion")
                    or any(v != "pass" for k, v in grades.items() if k != case["bad"])):
                raise ValueError(f"Invalid control {group} {case['issue']}: {grades}")
            controls.append(dict(group=group, issue=case["issue"], grades=grades))
    traces = []
    for project, pr, change, tag, behavior in CHANGES:
        repo = repos[project]
        sha = git(repo, "rev-parse", change)
        parent = git(repo, "rev-parse", sha + "^")
        if tag not in git(repo, "tag", "--contains", sha).splitlines():
            raise ValueError("Unreleased change")
        legacy = change == "987c2e4"
        cases = {CLICK: suite["tests"][CLICK]["code"]} if legacy else select(suite, project, pr)
        before, after = [run(repo, project, rev, cases, 3, legacy_click=legacy) for rev in (parent, sha)]
        changes = {k: [before[k], after[k]] for k in cases if before[k] != after[k]}
        if not changes or any(v not in {"pass", "assertion", "exception"}
                              for pair in changes.values() for v in pair):
            raise ValueError(f"Check boundary {change}: {changes}")
        traces.append(dict(project=project, revision=sha, parent=parent, tag=tag, behavior=behavior,
                           changes=changes))
        print(behavior, changes)
    return dict(controls=controls, traces=traces)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    for name in CUT:
        p.add_argument(name, type=Path)
    p.add_argument("suite", type=Path)
    p.add_argument("digest")
    p.add_argument("output", type=Path)
    args = p.parse_args()
    save(args.output, verify(vars(args), read_suite(args.suite, args.digest)))
