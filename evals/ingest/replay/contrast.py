"""Check alternative fixes and reviewed model edits against historical Click behavior."""

import argparse
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
import json
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

from grade import apply_edits, git, grade, snapshot


def tasks():
    data = Path(__file__).with_name("contrast.json").read_bytes()
    if sha256(data).hexdigest() != "7d9bbe91771272b7d3fc5e8d0f58e2ba47218898269faa0d07543e76762df25d":
        raise ValueError("Changed frozen checks")
    return json.loads(data)["cases"]


def candidates(case, original):
    for key in ("good", "other"):
        edit = {"start": case["lo"], "end": case["hi"], "lines": case[key]}
        yield key, apply_edits(original, case["ranges"], [edit])


def upstream(repo, case):
    original = git(repo, "show", case["base"] + ":src/click/" + case["file"]).decode()
    attempts = [({"id": key}, code, None) for key, code in candidates(case, original)]
    return case["issue"], grade(repo, case, original, attempts, study=True)["rows"]


def check(root, script):
    env = {"PATH": "/usr/bin:/bin", "HOME": str(root), "TMPDIR": str(root),
           "PYTHONPATH": str(root / "src"), "PYTHONHASHSEED": "0", "LANG": "en_US.UTF-8"}
    try:
        run = subprocess.run([sys.executable, "-B", "-c", script], cwd=root, env=env,
                             capture_output=True, timeout=8, stdin=subprocess.DEVNULL)
    except subprocess.TimeoutExpired:
        return "timeout"
    if run.returncode == 0:
        return "pass"
    return "assertion" if b"AssertionError" in run.stderr else "error"


def evaluate(repo, case, answers=None):
    issue = case["issue"]
    original = git(repo, "show", case["base"] + ":src/click/" + case["file"]).decode()
    scores = {}
    with TemporaryDirectory() as folder:
        root = Path(folder)
        snapshot(repo, case["base"], root, "src/click")
        target = root / "src/click" / case["file"]
        cache = {}

        def score(source):
            if source not in cache:
                target.write_text(source)
                cache[source] = [check(root, case[key]) for key in ("visible", "hidden")]
            return cache[source]

        if answers is None:
            scores["base"] = score(original)
            for key, code in candidates(case, original):
                scores[key] = score(code)
            with TemporaryDirectory() as directory:
                reference = Path(directory)
                snapshot(repo, case["fix"], reference, "src/click")
                scores["fix"] = [check(reference, case[k]) for k in ("visible", "hidden")]
        else:
            for answer in answers:
                if not answer["id"].startswith(f"{issue}-"):
                    continue
                try:
                    source = apply_edits(original, case["ranges"], answer["edits"])
                except (ValueError, SyntaxError):
                    scores[answer["id"]] = ["invalid", "invalid"]
                else:
                    scores[answer["id"]] = score(source)
    return issue, scores


def validate(scores):
    return (scores["base"] == ["assertion", "pass"]
            and scores["good"] == scores["fix"] == ["pass", "pass"]
            and scores["other"] == ["pass", "assertion"])


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("repo")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--answers", type=Path)
    mode.add_argument("--candidate-suites", action="store_true")
    parser.add_argument("--reviewed-sha256")
    args = parser.parse_args()
    cases = tasks()
    if args.candidate_suites:
        with ThreadPoolExecutor(max_workers=3) as pool:
            print(json.dumps(dict(pool.map(lambda c: upstream(args.repo, c), cases)), indent=2))
        return
    answers, digest = None, None
    if args.answers:
        data = args.answers.read_bytes()
        digest = sha256(data).hexdigest()
        if digest != args.reviewed_sha256:
            parser.error("Grade only the reviewed answer digest")
        answers = [json.loads(line) for line in data.splitlines()]
        expected = {f"{c['issue']}-{i}-{k}" for c in cases for i in (1, 2, 3)
                    for k in ("none", "unrelated", "selected")}
        if len(answers) != len(expected) or {r["id"] for r in answers} != expected:
            parser.error("Incomplete answers")
    with ThreadPoolExecutor(max_workers=4) as pool:
        results = dict(pool.map(lambda c: evaluate(args.repo, c, answers), cases))
    print(json.dumps({"sha256": digest, "results": results}, indent=2))
    if answers is None and not all(validate(s) for s in results.values()):
        parser.error("Alternative fixes must pass both controls in the required direction")


if __name__ == "__main__":
    main()
