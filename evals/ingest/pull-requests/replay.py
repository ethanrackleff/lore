"""Replay a fixed suite on both sides of each real integration or intermediate change."""

from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from prepare import CUT, HERE, load, parser, save
from freeze import verify
from probe import run


def stages(panel):
    for project in CUT:
        for item in panel[project]["prs"]:
            yield project, item, "merge", item
            if "revision" in item.get("early", {}):
                yield project, item, "early", item["early"]


def revisions(panel):
    return sorted({(project, row[field]) for project, _, _, row in stages(panel)
                   for field in ("base", "revision")})


def scripts(suite, project):
    return {k: v for k, v in suite["tests"].items() if k.split("/")[1] == project}


def validate(record, project, sha, tests, expected):
    if (record["project"] != project or record["revision"] != sha or record["suite"] != expected
            or record["count"] != len(tests) or not record["failures"].keys() <= tests.keys()
            or set(record["failures"].values()) - {"assertion", "exception"}):
        raise ValueError(f"Unverified snapshot {sha}")


def replay(repos, panel, suite, expected, folder, workers):
    verify(suite, expected)
    folder.mkdir(parents=True, exist_ok=True)
    jobs = revisions(panel)

    def visit(job):
        project, sha = job
        path = folder / f"{project}-{sha}.json"
        tests = scripts(suite, project)
        if path.exists():
            validate(load(path), project, sha, tests, expected)
            return
        result = run(repos[project], project, sha, tests)
        failures = {k: v for k, v in result.items() if v != "pass"}
        row = dict(project=project, revision=sha, suite=expected, count=len(tests), failures=failures)
        validate(row, project, sha, tests, expected)
        save(path, row)

    with ThreadPoolExecutor(max_workers=workers) as pool:
        for index, _ in enumerate(pool.map(visit, jobs), 1):
            if index % 10 == 0 or index == len(jobs):
                print(index, "of", len(jobs), flush=True)


if __name__ == "__main__":
    p = parser()
    p.add_argument("panel", type=Path)
    p.add_argument("digest")
    p.add_argument("--workers", type=int, default=4)
    args = p.parse_args()
    replay(vars(args), load(args.panel), load(HERE / "suite.json"), args.digest, args.output, args.workers)
