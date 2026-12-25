"""Admit only screened tests that execute an assertion twice on unchanged historical code."""

from collections import Counter

from prepare import ARMS, CUT, HERE, canonical, digest, inventory, load, parser, save
from probe import run, screen

PLAN = "a7b1f7efdd3a7c21c08fc8b71ffab94db99bcec2b769b7d5eaf97b52e00d24af"


def ids():
    return {f"pull-requests/{key}/{arm}/{n}" for key in inventory() for arm in ARMS for n in (1, 2, 3)}


def verify(suite, expected):
    if (canonical(suite) != expected or suite["inventory"] != canonical(inventory())
            or suite["audit"]["plan"] != PLAN or suite["outcomes"].keys() != ids()
            or set(suite["tests"]) != {k for k, v in suite["outcomes"].items() if v == "pass"}):
        raise ValueError("Wrong study inputs, changed tests or incomplete admissions")


def freeze(repos, folder, reviewed):
    answers = folder / "pull-requests-answers.json"
    audit = load(folder / "audit.json")
    if digest(answers.read_bytes()) != reviewed or audit["answers"] != reviewed or audit["plan"] != PLAN:
        raise ValueError("Inspect exact scripts before running")
    records = load(answers)
    if len(records) != 240 or {r["id"] for r in records} != ids():
        raise ValueError("Incomplete assignments")
    blocked = load(HERE / "screen.json")
    if not blocked.keys() <= ids():
        raise ValueError("Unexpected exclusion")
    outcomes, tests = {}, {}
    for project, (_, revision) in CUT.items():
        candidates = {}
        for row in records:
            key, answer = row["id"], row.get("answer")
            if key.split("/")[1] != project:
                continue
            if key in blocked:
                outcomes[key] = "restricted"
            elif row["status"] != "completed" or not isinstance(answer, dict):
                outcomes[key] = "incomplete"
            else:
                outcomes[key] = screen(answer.get("code"), project)
                if outcomes[key] == "ready":
                    candidates[key] = answer["code"]
        a, b = [run(repos[project], project, revision, candidates) for _ in range(2)]
        for key, code in candidates.items():
            outcomes[key] = a[key] if a[key] == b[key] else "unstable"
            if outcomes[key] == "pass":
                tests[key] = code
        print(project, Counter(v for k, v in outcomes.items() if k.split("/")[1] == project))
    return dict(audit=audit, inventory=canonical(inventory()), tests=tests, outcomes=outcomes)


if __name__ == "__main__":
    p = parser()
    p.add_argument("reviewed")
    args = p.parse_args()
    suite = freeze(vars(args), args.output, args.reviewed)
    save(HERE / "suite.json", suite)
    print(canonical(suite))
