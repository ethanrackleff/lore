"""Cross-check the release and commit evidence and publish compact results."""

import argparse
from collections import Counter
import json
from pathlib import Path

from generate import TARGETS
from replay import read_suite, releases, store, tests_for


def read(path):
    return json.loads(path.read_text())


def collect(repos, suite, digest, folder):
    traces = read(folder / "traces.json")
    known = read(folder / "boundaries.json")
    rows, changed = [], set()
    grouped = {}
    for name, target in TARGETS.items():
        tests = tests_for(suite, name)
        for release in releases(repos[name], target):
            tag = release["tag"]
            filename = f"{name}-{tag}.json"
            observed = read(folder / "releases" / filename)
            upstream = read(folder / "controls-final" / ("upstream-" + filename))
            if (observed["suite"] != digest or set(observed["results"]) != set(tests) or
                    any(r["revision"] != release["revision"] for r in (observed, upstream)) or
                    upstream["diagnostic"] or upstream["returncode"] or not upstream["passed"]):
                raise ValueError("Release verification failed " + filename)
            failures = {key: status for key, status in observed["results"].items() if status != "pass"}
            if set(failures.values()) - {"assertion", "exception"}:
                raise ValueError("Review incomplete execution on " + filename)
            changed.update(failures)
            rows.append(dict(project=name, **release, failures=failures, upstream={
                k: upstream[k] for k in ("passed", "skipped", "xfailed", "xpassed", "deselected",
                                         "failed", "errors", "python", "pytest", "markupsafe")}))
    for trace in traces:
        if (set(trace["before"]) != set(trace["after"]) or set(trace["before"].values()) != {"pass"}
                or set(trace["after"].values()) - {"assertion", "exception"}):
            raise ValueError("Transition was not reproduced")
    if changed != {key for trace in traces for key in trace["after"]}:
        raise ValueError("Unexplained failing assignment")
    for arm in ("none", "history"):
        tests = {key for key in suite["tests"] if key.split("/")[3] == arm}
        outcomes = Counter(v for k, v in suite["outcomes"].items() if k.split("/")[3] == arm)
        grouped[arm] = dict(admission=dict(outcomes), decisions=len({tuple(k.split("/")[1:3]) for k in tests}),
                            changed=len(tests & changed), stable=len(tests - changed),
                            alerts=sum(len(tests.intersection(r["failures"])) for r in rows),
                            runs=sum(sum(k.split("/")[1] == r["project"] for k in tests)
                                     for r in rows if r["tag"] != TARGETS[r["project"]]["release"]))
    return dict(suite=digest, summary=grouped, releases=rows, transitions=traces, positive_controls=known)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("click", type=Path)
    p.add_argument("jinja", type=Path)
    p.add_argument("suite", type=Path)
    p.add_argument("digest")
    p.add_argument("folder", type=Path)
    p.add_argument("output", type=Path)
    args = p.parse_args()
    result = collect(vars(args), read_suite(args.suite, args.digest), args.digest, args.folder)
    print(result["summary"])
    store(args.output, result)
