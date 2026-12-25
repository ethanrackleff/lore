"""Run each selected change's original suite and keep resumable revision-level results."""

import argparse
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from prepare import CUT, git, load, save
from upstream import run


def original(repo, project, sha):
    try:
        return run(repo, project, sha)
    except RuntimeError as exc:
        if project != "markdown" or "IndentationError: unexpected indent" not in str(exc):
            raise
        path = "tests/test_apis.py"
        try:
            compile(git(repo, "show", sha + ":" + path), path, "exec")
        except IndentationError as syntax:
            return dict(project=project, revision=sha, collection_error=path,
                        line=syntax.lineno, reason=syntax.msg)
        raise


def controls(repo, project, panel, destination, workers=2, early=False):
    destination.mkdir(parents=True, exist_ok=True)
    revisions = [panel[project]["cutoff"], *(item["revision"] for item in panel[project]["prs"])]
    if early:
        revisions.extend(item["early"]["revision"] for item in panel[project]["prs"]
                         if "revision" in item["early"])

    def check(sha):
        path = destination / (project + "-" + sha + ".json")
        if not path.exists():
            result = original(repo, project, sha)
            save(path, result)
        record = load(path)
        if record["project"] != project or record["revision"] != sha:
            raise ValueError("Invalid control")
        if record.get("collection_error"):
            print(project, sha[:10], record["collection_error"], record["reason"], flush=True)
            return
        if record["passed"] < 1:
            raise ValueError("No completed tests")
        print(project, sha[:10], record["passed"], record["failed"], record["errors"], flush=True)

    with ThreadPoolExecutor(max_workers=workers) as pool:
        list(pool.map(check, dict.fromkeys(revisions)))


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("project", choices=CUT)
    p.add_argument("repo", type=Path)
    p.add_argument("panel", type=Path)
    p.add_argument("destination", type=Path)
    p.add_argument("--workers", type=int, default=2)
    p.add_argument("--early", action="store_true")
    args = p.parse_args()
    controls(args.repo, args.project, load(args.panel), args.destination, args.workers, args.early)
