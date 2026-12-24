"""Replay the frozen compatibility checks on previously reviewed Click answers."""

import argparse
from hashlib import sha256
import json
from pathlib import Path

from contrast import evaluate, tasks


BATCHES = [
    ("vault-answers", "vault-official", "cases",
     "30b52bd569012faf43fac49058941eb7024c2b85e01eaf933b3fc4d91f8fb970"),
    ("study-answers", "study-grades", "study",
     "39cf448e990579333688a5e807dfa303d61785758f8c48a56385c3325ff6203c"),
    ("expanded-hosted", "expanded-hosted-grades", "expanded",
     "38dcbb2c4a92c8b35cda79802d0b5a36589994e0ea7a7ee9541c5e1ebf9e0d38"),
]


def manifest(name):
    data = json.loads(Path(__file__).with_name(name + ".json").read_text())
    return data if isinstance(data, list) else data["cases"]


def archive(folder):
    cases = {c["issue"]: c for c in tasks()}
    seen = set()
    for name, grades, study, digest in BATCHES:
        data = (folder / f"click-{name}.jsonl").read_bytes()
        report = json.loads((folder / f"click-{grades}.json").read_text())
        if sha256(data).hexdigest() != digest or report["sha256"] != digest or report["diagnostics"]:
            raise ValueError("Unreviewed answers or mismatched grades")
        answers = [json.loads(line) for line in data.splitlines()]
        scores = {c["issue"]: c for c in report["cases"]}
        for old in manifest(study):
            issue = old["issue"]
            if issue not in cases:
                continue
            task = cases[issue]
            fields = ("file", "fix", "base", "tests", "red", "problem", "ranges", "context")
            if issue in seen or any(task.get(k) != old.get(k) for k in fields):
                raise ValueError(f"Changed or repeated issue {issue}")
            seen.add(issue)
            batch = [r for r in answers if r["id"].startswith(f"{issue}-")]
            ids = {r["id"] for r in batch}
            rows = scores[issue]["rows"]
            if len(ids) != 9 or len(batch) != 9 or len(rows) != 9 or ids != {r["id"] for r in rows}:
                raise ValueError(f"Missing or duplicate answers for {issue}")
            passed = {r["id"] for r in rows if r["passed"]}
            yield task, [r for r in batch if not r.get("reusedFrom")], passed
    if seen != cases.keys():
        raise ValueError("Incomplete archive")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("repo")
    parser.add_argument("folder", type=Path)
    args = parser.parse_args()
    batches = list(archive(args.folder))
    results = []
    for task, answers, passed in batches:
        issue, scores = evaluate(args.repo, task, answers)
        green = [v for k, v in scores.items() if k in passed]
        if any(v[0] != "pass" or v[1] not in ("pass", "assertion") for v in green):
            raise ValueError(f"Unexpected outcome on upstream pass for {issue}")
        results.append(dict(issue=issue, distinct=len(answers), upstream=len(green),
                            failed_history=sum(v[1] == "assertion" for v in green)))
    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
