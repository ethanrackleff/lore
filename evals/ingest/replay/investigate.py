"""Compare frozen Click submissions with post-study behavioral checks."""

import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from grade import apply_edits, checks, git, grade, snapshot

ROOT = Path(__file__).parent
ARMS = ("none", "lore", "ideal")
PROBES = [
    (2697, "test_path_with_control_characters"),
    (2813, "test_nearest_option"),
    (2897, "test_flag_and_ordinary_default"),
    (2971, "test_envvar_name_only"),
    (3069, "test_skip_absent_conversion"),
    (3084, "test_optional_value_without_default"),
    (3360, "test_indented_usage"),
    (3487, "test_blank_and_binary_lines"),
    (2809, "test_hidden_input_feedback"),
    (2809, "test_hidden_input_retry"),
]

DIAGNOSTIC_EDITS = {
    2897: ("2897-1-none", "            else:\n                self.type = type\n", ""),
    3487: ("3487-1-lore", '        elif isinstance(out, str):\n            out += "\\n"',
           '        if isinstance(out, str):\n            out += "\\n"'),
}


def compare_patches(repo, cases, answers, grades):
    counts = {arm: dict(passes=0, exact_files=0, broken_checks=0) for arm in ARMS}
    for issue, case in cases.items():
        target = ":src/click/" + case["file"]
        original = git(repo, "show", case["base"] + target).decode()
        reference = git(repo, "show", case["fix"] + target).decode()
        for row in grades[issue]:
            trial = row["id"]
            count = counts[trial.rsplit("-", 1)[1]]
            count["broken_checks"] += len(row.get("broken", []))
            if row["passed"]:
                code = apply_edits(original, case["ranges"], answers[trial]["edits"])
                count["passes"] += 1
                count["exact_files"] += int(code == reference)
    return counts


def isolate_edit(repo, case, original, answers):
    trial, before, after = DIAGNOSTIC_EDITS[case["issue"]]
    code = apply_edits(original, case["ranges"], answers[trial]["edits"])
    if code.count(before) != 1:
        raise ValueError(f"Expected one matching edit in {trial}")
    attempts = [({"id": trial}, code, None),
                ({"id": trial + "-diagnostic"}, code.replace(before, after), None)]
    return grade(repo, case, original, attempts, study=True)["rows"]


def investigate(repo, case, answers, grades, name):
    issue = case["issue"]
    target = ":src/click/" + case["file"]
    original = git(repo, "show", case["base"] + target).decode()
    reference = git(repo, "show", case["fix"] + target).decode()
    with TemporaryDirectory() as folder:
        root = Path(folder)
        snapshot(repo, case["base"], root, "src/click", "pyproject.toml")
        (root / "probes.py").write_bytes((ROOT / "probes.py").read_bytes())
        observed = {}

        def passes(code):
            if code not in observed:
                status = checks(root, dict(case, hash_seeds=(0, 2)), code, name)
                if len(status) != 1 or list(status.values())[0] not in ("pass", "failure"):
                    raise ValueError(f"Unexpected result for {issue}: {status}")
                observed[code] = list(status.values())[0] == "pass"
            return observed[code]

        if not passes(reference):
            raise ValueError(f"Maintainer reference failed {name}")
        results = {}
        for row in grades:
            if not row["passed"] and issue != 2809:
                continue
            if row["failure"] not in (None, "tests"):
                continue
            code = apply_edits(original, case["ranges"], answers[row["id"]]["edits"])
            results[row["id"]] = passes(code)
        report = dict(issue=issue, probe=name, base=passes(original), reference=True, results=results)
        if issue in DIAGNOSTIC_EDITS:
            report["diagnostic"] = isolate_edit(repo, case, original, answers)
        return report


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("repo", type=Path)
    parser.add_argument("answers", type=Path)
    parser.add_argument("grades", type=Path)
    parser.add_argument("--reviewed-sha256", required=True)
    args = parser.parse_args()
    data = args.answers.read_bytes()
    digest = hashlib.sha256(data).hexdigest()
    report = json.loads(args.grades.read_text())
    if digest != args.reviewed_sha256 or report["sha256"] != digest or report["diagnostics"]:
        raise ValueError("Reviewed answers and upstream grades must match")
    rows = list(map(json.loads, data.splitlines()))
    answers = {row["id"]: row for row in rows}
    cases = {c["issue"]: c for c in json.loads((ROOT / "study.json").read_text())["cases"]}
    grades = {case["issue"]: case["rows"] for case in report["cases"]}
    if (len(rows) != len(answers) or len(answers) != 9 * len(cases)
            or len(report["cases"]) != len(grades) or grades.keys() != cases.keys()):
        raise ValueError("Duplicate or missing assignments")
    for issue in cases:
        expected = {f"{issue}-{n}-{arm}" for n in (1, 2, 3) for arm in ARMS}
        if (len(grades[issue]) != 9 or {row["id"] for row in grades[issue]} != expected
                or not expected <= answers.keys()):
            raise ValueError(f"Incomplete assignments for {issue}")
    counts = compare_patches(args.repo, cases, answers, grades)
    with ThreadPoolExecutor(max_workers=3) as pool:
        runs = [pool.submit(investigate, args.repo, cases[i], answers, grades[i], name)
                for i, name in PROBES]
        print(json.dumps(dict(sha256=digest, counts=counts, cases=[r.result() for r in runs]), indent=2))


if __name__ == "__main__":
    main()
