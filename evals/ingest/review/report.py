"""Score the matched review experiment with one independent unit per issue."""

import argparse
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
import random

from grade import load


ARMS = ("none", "history")
DISAGREEMENT = {"assertion", "exception"}


def contrast(rows, metric):
    differences = [r["history"][metric] - r["none"][metric] for r in rows]
    if not differences:
        return None
    rng = random.Random(936)
    def percent(values):
        return round(100 * sum(values) / (3 * len(values)), 2)
    draws = sorted(percent(rng.choices(differences, k=len(rows))) for _ in range(10000))
    return dict(points=percent(differences), interval=[draws[249], draws[9749]],
                wins=sum(d > 0 for d in differences), losses=sum(d < 0 for d in differences),
                ties=differences.count(0))


def issue(case, grades, truth, reviews, judged):
    key = case["id"]
    labels = {v: k for k, v in truth["labels"].items()}
    choice = truth["choice"]
    state = truth["attempts"][choice-1] if choice else "unverified"
    record = dict(id=key, group=case["group"], wave=case["wave"], repo=case["repo"],
                  rank=case["rank"][:3], prior=case["prior"], state=state)
    for arm in ARMS:
        count = Counter(usable=0, alarm=0, caught=0, review_alarm=0, review_caught=0,
                        raw=0, invalid_review=0, review_clear=0, issued=0, abstained=0, invalid_check=0)
        for n in (1, 2, 3):
            rid = f"{key}/check/single/{arm}/{n}"
            outcomes = grades[rid]
            if outcomes[0] == "abstain":
                count["abstained"] += 1
            if outcomes[0] == "pass":
                count["issued"] += 1
                if outcomes[1] in DISAGREEMENT:
                    count["alarm"] += 1
                if outcomes[1] == "pass":
                    count["usable"] += 1
                    if choice and truth["grades"][rid][0] in DISAGREEMENT:
                        count["caught"] += 1
            else:
                count["invalid_check"] += outcomes[0] != "abstain"
            for label, token in labels.items():
                review_id = f"{key}/review/{token}/{arm}/{n}"
                row = reviews[review_id]
                answer = row.get("answer") or {}
                if row["status"] != "completed" or not isinstance(answer.get("flag"), bool):
                    count["invalid_review"] += 1
                elif answer["flag"]:
                    if label == "reference":
                        count["review_alarm"] += 1
                    else:
                        count["raw"] += 1
                        masked = sha256(review_id.encode()).hexdigest()[:12]
                        count["review_caught"] += int(judged[masked])
                elif label == "reference":
                    count["review_clear"] += 1
        record[arm] = dict(count)
    return record


def summary(rows):
    survivors = [r for r in rows if r["state"] == "survived"]
    verified = [r for r in rows if r["state"] != "unverified"]
    def total(items, arm):
        stats = Counter()
        for item in items:
            stats.update(item[arm])
        return dict(stats)
    counts = {arm: dict(all=total(rows, arm), survived=total(survivors, arm),
                        verified=total(verified, arm),
                        covered=sum(bool(r[arm]["usable"]) for r in rows),
                        caught_issues=sum(bool(r[arm]["caught"]) for r in survivors),
                        review_issues=sum(bool(r[arm]["review_caught"]) for r in survivors),
                        review_separated=sum(r[arm]["review_caught"] >= 2
                                             and r[arm]["review_clear"] >= 2 for r in survivors),
                        check_separated=sum(r[arm]["caught"] >= 2 for r in survivors),
                        review_flagged_fixes=sum(r[arm]["review_alarm"] >= 2 for r in rows),
                        check_flagged_fixes=sum(r[arm]["alarm"] >= 2 for r in rows))
              for arm in ARMS}
    return dict(issues=len(rows), verified=len(verified), survivors=len(survivors),
                upstream=len(verified)-len(survivors), counts=counts,
                tests=contrast(survivors, "caught"), review=contrast(survivors, "review_caught"),
                false_tests=contrast(rows, "alarm"), false_review=contrast(rows, "review_alarm"))


def summarize(rows, usage, waves):
    contracts = load(Path(__file__).parent, "contract-audit")
    groups = {g: summary([r for r in rows if g in (r["group"], r["wave"], r["repo"])])
              for g in [*waves, "ordinary", "targeted", "click", "jinja"]}
    groups["supported"] = summary([r for r in rows if contracts.get(r["id"])])
    groups["prior_retrieved"] = summary([r for r in rows if r["prior"] in r["rank"]])
    return dict(total=summary(rows), groups=groups, usage=usage, rows=rows)


def report(folder, waves):
    cases = load(folder, "frozen")
    rows, usage = [], {}
    for wave in waves:
        grades = load(folder, wave + "-check-grades")
        truth = load(folder, wave + "-truth")
        review = load(folder, wave + "-review-answers")
        reviews = {r["id"]: r for r in review}
        if len(review) != len(reviews) or len(review) != 6*sum(len(x["labels"]) for x in truth.values()):
            raise ValueError("Incomplete reviews")
        judged = load(folder, wave + "-judged")
        packet = load(folder, wave + "-masked")
        if set(judged) != {r["id"] for r in packet} or not all(type(x) is bool for x in judged.values()):
            raise ValueError("Invalid adjudication")
        for c in cases:
            if c["wave"] == wave:
                rows.append(issue(c, grades[c["id"]], truth[c["id"]], reviews, judged))
        for file in sorted(folder.glob(wave+"-*-answers.json")):
            for r in json.loads(file.read_text()):
                _, kind, _, arm, _ = r["id"].split("/")
                entry = usage.setdefault(kind+"-"+arm, Counter())
                entry.update(requests=1, incomplete=int(r["status"] != "completed"),
                             **{k: r[k] for k in ["usdMicros", "ms", "input", "output"]})
    return summarize(rows, usage, waves)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("source", type=Path, help="Raw run directory or exported results.json")
    p.add_argument("--pilot", action="store_true")
    a = p.parse_args()
    if a.source.is_file():
        if a.pilot:
            p.error("Use groups.pilot in the public report")
        data = json.loads(a.source.read_text())
        result = summarize(data["issues"], data["usage"], ["pilot", "extension"])
    else:
        result = report(a.source, ["pilot"] if a.pilot else ["pilot", "extension"])
    print(json.dumps(result, indent=2))
