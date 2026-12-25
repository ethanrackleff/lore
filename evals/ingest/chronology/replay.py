"""Replay an immutable suite on release tags and trace failing tests through Git history."""

import argparse
from collections import Counter
import json
from pathlib import Path
import re
import subprocess
import sys

from execute import run
from generate import TARGETS, digest, git

HERE = Path(__file__).resolve().parent


def releases(repo, target):
    version = tuple(map(int, target["release"].split(".")))
    tags = git(repo, "tag", "--contains", target["revision"]).splitlines()
    result = []
    for tag in tags:
        if not re.fullmatch(r"\d+\.\d+\.\d+", tag) or tuple(map(int, tag.split("."))) < version:
            continue
        rev = git(repo, "rev-parse", tag + "^{commit}")
        result.append(dict(tag=tag, revision=rev, time=git(repo, "show", "-s", "--format=%ct", rev)))
    result.sort(key=lambda x: (int(x["time"]), x["tag"]))
    if not result or result[0]["revision"] != target["revision"]:
        raise ValueError("Cutoff must be the first release")
    return result


def read_suite(path, expected):
    data = path.read_bytes()
    if digest(data) != expected:
        raise ValueError("Unexpected suite digest")
    suite = json.loads(data)
    if suite["targets"] != TARGETS or set(suite["tests"]) != {
            k for k, v in suite["outcomes"].items() if v == "pass"}:
        raise ValueError("Invalid suite")
    return suite


def tests_for(suite, project):
    return {k: v for k, v in suite["tests"].items() if k.split("/")[1] == project}


def store(path, data):
    with path.open("x") as output:
        json.dump(data, output, indent=2, sort_keys=True)
        output.write("\n")


def controls(python, repo, project, revision):
    code = ("import json,sys,upstream;from pathlib import Path;"
            "print(json.dumps(upstream.run(Path(sys.argv[1]),sys.argv[2],sys.argv[3])))")
    cmd = [str(python), "-B", "-c", code, str(repo.resolve()), project, revision]
    result = subprocess.run(cmd, cwd=HERE, capture_output=True, timeout=100)
    if result.returncode:
        raise RuntimeError(result.stderr.decode(errors="replace")[-1300:])
    return json.loads(result.stdout)


def replay(args):
    suite = read_suite(args.suite, args.digest)
    args.directory.mkdir(parents=True, exist_ok=True)
    for project, target in TARGETS.items():
        repo = getattr(args, project)
        tests = tests_for(suite, project)
        for release in releases(repo, target):
            rev, tag = release["revision"], release["tag"]
            base = dict(project=project, suite=args.digest, **release)
            path = args.directory / f"{project}-{tag}.json"
            if path.exists():
                old = json.loads(path.read_text())
                if any(old.get(k) != v for k, v in base.items()) or set(old["results"]) != set(tests):
                    raise ValueError("Mismatched replay checkpoint")
                continue
            state = run(repo, project, rev, tests, args.workers)
            if rev == target["revision"] and set(state.values()) != {"pass"}:
                raise ValueError("Cutoff replay changed")
            store(path, dict(**base, results=state))
            print(project, tag, Counter(state.values()), flush=True)


def baseline(args):
    read_suite(args.suite, args.digest)
    args.directory.mkdir(parents=True, exist_ok=True)
    for project, target in TARGETS.items():
        repo = getattr(args, project)
        python = args.jinja_python if project == "jinja" else sys.executable
        for release in releases(repo, target):
            rev, tag = release["revision"], release["tag"]
            path = args.directory / f"upstream-{project}-{tag}.json"
            if path.exists():
                if json.loads(path.read_text())["revision"] != rev:
                    raise ValueError("Unexpected control revision")
                continue
            try:
                result = controls(python, repo, project, rev)
            except RuntimeError as e:
                print(project, tag, str(e)[-430:], flush=True)
                continue
            store(path, dict(tag=tag, **result))
            print(project, tag, result["passed"], result["failed"], result["errors"], flush=True)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("mode", choices=("replay", "baseline"))
    p.add_argument("click", type=Path)
    p.add_argument("jinja", type=Path)
    p.add_argument("suite", type=Path)
    p.add_argument("digest")
    p.add_argument("directory", type=Path)
    p.add_argument("--workers", type=int, default=2)
    p.add_argument("--jinja-python", type=Path, default=Path(sys.executable))
    cfg = p.parse_args()
    (baseline if cfg.mode == "baseline" else replay)(cfg)
