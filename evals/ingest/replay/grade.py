"""Inspect a frozen Click run, then test only the reviewed batch in disposable trees."""

import argparse
import ast
from concurrent.futures import ThreadPoolExecutor
import difflib
import hashlib
import io
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import xml.etree.ElementTree as ET


CASES = json.loads(Path(__file__).with_name("cases.json").read_text())


class CollectionFailure(RuntimeError):
    pass


def candidate_import_error(result, filename):
    if result.returncode not in (2, 4):
        return False
    output = result.stdout.decode(errors="replace")
    if not ("ERROR collecting" in output or "ImportError while loading conftest" in output):
        return False
    if re.search(r"INTERNALERROR|KeyboardInterrupt|PermissionError|OSError|MemoryError|"
                 r"FileNotFoundError|No space left on device", output):
        return False
    target = re.escape("src/click/" + filename)
    if re.search(r"ImportError: cannot import name [^\n]+\(" + r"[^\n]*" + target + r"\)", output):
        return True
    return bool(re.search(target + r":\d+: in ", output)
                and re.search(r"\b(?:Import|ModuleNotFound|Attribute|Name|Type|Value)Error:", output))


def git(repo, *args):
    return subprocess.check_output(["git", "-C", str(repo), *args])


def apply_edits(original, ranges, edits):
    if not isinstance(edits, list) or not 1 <= len(edits) <= 12:
        raise ValueError("invalid_response")
    replacements = []
    for edit in edits:
        if not isinstance(edit, dict) or set(edit) != {"start", "end", "lines"}:
            raise ValueError("invalid_edit")
        lo, hi, lines = edit["start"], edit["end"], edit["lines"]
        if type(lo) is not int or type(hi) is not int or not any(
            a <= lo <= hi <= b for a, b in ranges
        ):
            raise ValueError("outside_excerpt")
        if not isinstance(lines, list) or any(
            not isinstance(s, str) or any(ord(c) < 32 for c in s) for s in lines
        ):
            raise ValueError("invalid_lines")
        replacements.append((lo, hi, lines))
    source = original.splitlines()
    bound = len(source) + 1
    for lo, hi, lines in sorted(replacements, reverse=True):
        if hi >= bound:
            raise ValueError("overlap")
        source[lo - 1 : hi] = lines
        bound = lo
    changed = "\n".join(source) + "\n"
    ast.parse(changed)
    return changed


def snapshot(repo, rev, root, *paths):
    data = git(repo, "archive", rev, *paths)
    with tarfile.open(fileobj=io.BytesIO(data)) as archive:
        archive.extractall(root, filter="data")


def checks(pristine, case, source, probe=None):
    results = []
    for seed in case.get("hash_seeds", (0,)):
        with tempfile.TemporaryDirectory() as directory:
            root = shutil.copytree(pristine, Path(directory) / "click")
            results.append(run_checks(root, case, source, probe, seed))
    first = results[0]
    for other in results[1:]:
        if first.keys() != other.keys():
            raise RuntimeError("Test collection changed between hash seeds")
        for name, status in other.items():
            if status != first[name]:
                if "skipped" in (first[name], status):
                    raise RuntimeError("Skip status changed between hash seeds")
                first[name] = "error" if "error" in (first[name], status) else "failure"
    return first


def run_checks(root, case, source, probe, seed):
    (root / "src" / "click" / case["file"]).write_text(source)
    with tempfile.TemporaryDirectory(dir=root) as home:
        report = Path(home) / "checks.xml"
        env = dict(
            HOME=home, TMPDIR=home, PYTHONPATH=str(root / "src"),
            PYTEST_DISABLE_PLUGIN_AUTOLOAD="1", PYTHONHASHSEED=str(seed), LANG="en_US.UTF-8",
            PATH=os.pathsep.join([str(Path(sys.executable).parent), "/usr/bin", "/bin"]),
        )
        selected = [f"probes.py::{probe}"] if probe else [
            "tests/" + t + ".py" for t in case["tests"]
        ]
        if case.get("windows_color") or "test_commands" in case["tests"]:
            plugin = "windows_color" if case.get("windows_color") else "abort_check"
            shutil.copyfile(Path(__file__).with_name(plugin + ".py"), root / (plugin + ".py"))
            selected = ["-p", plugin, *selected]
        result = subprocess.run(
            [sys.executable, "-B", "-m", "pytest", "--tb=short", "-q", "-p", "no:cacheprovider",
             "--junitxml", str(report), *selected],
            cwd=root, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT, timeout=30,
        )
        if candidate_import_error(result, case["file"]):
            raise CollectionFailure(f"Import failed in {case['file']}")
        if result.returncode not in (0, 1) or not report.is_file():
            raise RuntimeError(f"pytest could not finish issue {case['issue']} (exit {result.returncode})")
        cases = ET.parse(report).findall(".//testcase")
        status = {}
        for test in cases:
            name = test.get("classname") + "::" + test.get("name")
            if name in status:
                raise RuntimeError("Duplicate test ID")
            status[name] = next(
                (tag for tag in ("error", "failure", "skipped") if test.find(tag) is not None),
                "pass",
            )
        if not status or (result.returncode == 1) != any(
            s in ("error", "failure") for s in status.values()
        ):
            raise RuntimeError("Incomplete test report")
        return status


def grade(repo, case, original, attempts, probe=None, *, study=False):
    if study:
        case = dict(case, hash_seeds=(0, 2))
    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        paths = ["src/click"]
        for config in ("pyproject.toml", "setup.cfg"):
            if git(repo, "ls-tree", "--name-only", case["base"], "--", config):
                paths.append(config)
        if git(repo, "ls-tree", "--name-only", case["base"], "--", "docs/conf.py"):
            paths.append("docs/conf.py")
        snapshot(repo, case["base"], root, *paths)
        snapshot(repo, case["fix"], root, "tests")
        if probe:
            module = "expanded_probes.py" if case.get("group") == "targeted" else "probes.py"
            (root / "probes.py").write_bytes(Path(__file__).with_name(module).read_bytes())
        fixed = git(repo, "show", case["fix"] + ":src/click/" + case["file"]).decode()
        base = checks(root, case, original, probe)
        reference = checks(root, case, fixed, probe)
        red = {k for k, v in base.items() if v == "failure"}
        green = {k for k, v in base.items() if v == "pass"}
        if (len(red) != (0 if probe else case["red"]) or not green or "error" in base.values()
                or base.keys() != reference.keys()
                or {k for k, v in reference.items() if v == "pass"} != green | red
                or any(v in ("error", "failure") for v in reference.values())):
            raise RuntimeError(f"Upstream controls disagree for issue {case['issue']}")
        rows = []
        scored = {}
        for row, code, reason in attempts:
            score = {"id": row["id"], "passed": False, "failure": reason}
            if code is not None:
                if study and code in scored:
                    rows.append(dict(scored[code], id=row["id"]))
                    continue
                try:
                    observed = checks(root, case, code, probe)
                except subprocess.TimeoutExpired:
                    score["failure"] = "timeout"
                except CollectionFailure:
                    if not study:
                        raise
                    score["failure"] = "collection"
                else:
                    if observed.keys() != base.keys():
                        raise RuntimeError("Test collection changed")
                    missed = sorted(k for k in red if observed[k] != "pass")
                    broken = sorted(k for k in green if observed[k] != "pass")
                    passed = observed == reference
                    score.update(passed=passed, missed=missed, broken=broken,
                                 failure=None if passed else "tests")
                if study:
                    scored[code] = score
            rows.append(score)
        return dict(issue=case["issue"], red=sorted(red), green=len(green),
                    skipped=len(base)-len(red)-len(green), rows=rows)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("repo", type=Path)
    parser.add_argument("answers", type=Path, nargs="?")
    parser.add_argument("--reviewed-sha256")
    parser.add_argument("--diagnostics", action="store_true")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--vault", action="store_true",
                        help="Expect the none, lore and ideal conditions")
    mode.add_argument("--study", action="store_true",
                        help="Grade the expanded study using the vault conditions")
    mode.add_argument("--prospective", action="store_true",
                        help="Grade paired repairs with and without retrieved history")
    mode.add_argument("--expanded", action="store_true",
                      help="Grade the ordinary and constraint-selected Click samples")
    mode.add_argument("--contrast", action="store_true",
                      help="Grade independently written repairs for the paired-fix study")
    mode.add_argument("--formats", action="store_true", help="Grade the five memory conditions")
    mode.add_argument("--calibration", action="store_true", help="Grade the separate no-memory pilot")
    parser.add_argument("--controls", action="store_true",
                        help="Run only the upstream study controls without any model answers")
    args = parser.parse_args()
    two_seeds = args.study or args.prospective or args.expanded or args.contrast or args.formats or args.calibration
    if two_seeds and args.diagnostics and not args.expanded:
        parser.error("Only the pilot and expanded study have supplemental probes")
    if args.controls and (not two_seeds or args.answers or args.reviewed_sha256 is not None):
        parser.error("--controls requires a study mode and excludes answers and review digests")
    if not args.controls and args.answers is None:
        parser.error("An answers file is required unless using --controls")
    cases = CASES
    conditions = ("none", "lore", "ideal") if args.vault or args.study else ("none", "unrelated", "relevant")
    if args.study:
        cases = json.loads(Path(__file__).with_name("study.json").read_text())["cases"]
    if args.prospective:
        cases = json.loads(Path(__file__).with_name("prospective.json").read_text())["cases"]
        conditions = ("none", "lore")
    if args.expanded or args.contrast:
        name = "contrast.json" if args.contrast else "expanded.json"
        cases = json.loads(Path(__file__).with_name(name).read_text())["cases"]
        conditions = ("none", "unrelated", "selected")
    if args.formats or args.calibration:
        manifest = json.loads(Path(__file__).with_name("formats.json").read_text())
        cases = manifest["calibration" if args.calibration else "cases"]
        conditions = ("none",) if args.calibration else ("none", "unrelated", "original", "prose", "structured")
    if not cases or len({c["issue"] for c in cases}) != len(cases):
        raise ValueError("Expected a nonempty set of distinct issues")
    data = b"" if args.controls else args.answers.read_bytes()
    digest = None if args.controls else hashlib.sha256(data).hexdigest()
    if args.reviewed_sha256 and args.reviewed_sha256 != digest:
        raise ValueError("Batch changed since review")
    rows = [json.loads(line) for line in data.splitlines()]
    expected = {f"{c['issue']}-{i}-{condition}" for c in cases for i in (1, 2, 3)
                for condition in conditions}
    if not args.controls and (len(rows) != len(expected) or {r["id"] for r in rows} != expected):
        raise ValueError("Expected the complete set of unique attempts")
    jobs = []
    for case in cases:
        probe = None
        if args.expanded and args.diagnostics:
            if case["group"] != "targeted":
                continue
            probe = f"test_{case['issue']}"
        elif args.diagnostics:
            probe = {2939: "test_prompt_abort", 3458: "test_flag_source"}.get(case["issue"])
            if probe is None:
                continue
        original = git(args.repo, "show", case["base"] + ":src/click/" + case["file"]).decode()
        attempts = []
        for row in rows:
            if not row["id"].startswith(str(case["issue"]) + "-"):
                continue
            try:
                changed = apply_edits(original, case["ranges"], row["edits"])
                reason = None
            except (SyntaxError, ValueError) as error:
                changed = None
                reason = "syntax" if isinstance(error, SyntaxError) else str(error)
            attempts.append((row, changed, reason))
            if not args.reviewed_sha256:
                print(row["id"], reason or "")
                if changed is not None:
                    print("".join(difflib.unified_diff(
                        original.splitlines(True), changed.splitlines(True), n=0)))
        if args.reviewed_sha256 or args.controls:
            jobs.append((args.repo, case, original, attempts, probe))
    if args.reviewed_sha256 or args.controls:
        if two_seeds:
            with ThreadPoolExecutor(max_workers=4) as pool:
                reports = list(pool.map(lambda job: grade(*job, study=True), jobs))
        else:
            reports = [grade(*job) for job in jobs]
        print(json.dumps({"sha256": digest, "diagnostics": args.diagnostics, "cases": reports}, indent=2))
    else:
        print("SHA256", digest)


if __name__ == "__main__":
    main()
