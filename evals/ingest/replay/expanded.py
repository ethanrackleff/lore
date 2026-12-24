"""Prepare blind repair packets and audit outcomes for the Click coverage study."""

import argparse
from collections import Counter
from datetime import datetime
from hashlib import sha256
import json
from pathlib import Path

from grade import git


ROOT = Path(__file__).parent
SELECTION = "b2dde5f44e24bd8a17d28e289ea712fc35859bc07d8b2f3ffff34f94b84e46a6"
MANIFEST = "eceeec07e5cb06b806af42ee458d7fcba68512e71c11f97e564bd032904c0162"
ARMS = ("none", "unrelated", "selected")
BLOCKS = ((1732, 2012, 1708, 1849), (1538, 2131, 1605, 2001), (1548, 1692, 1978))


def digest(value):
    return sha256(value.encode()).hexdigest()


def load(name, expected=None):
    data = (ROOT / name).read_text()
    if expected and digest(data) != expected:
        raise ValueError(f"Frozen input changed: {name}")
    return json.loads(data)


def study():
    selection = load("expanded-selection.json", SELECTION)
    manifest = load("expanded.json", MANIFEST)
    history = load("decisions.json") + load("study.json")["decisions"] + selection["history"]
    return manifest, selection["reports"], {row["pr"]: row for row in history}


def assignment(issue, repeat, slot):
    order = sorted(ARMS, key=lambda arm: digest(f"expanded-{issue}-{arm}"))
    return order[(slot + repeat - 1) % len(ARMS)]


def verify(repo, manifest, reports, history):
    ranks = {r["issue"]: r["rank"] for r in manifest["rankings"]}
    chosen = []
    for i, report in enumerate(reports):
        issue = report["issue"]
        ancestors = set(git(repo, "rev-list", report["base"]).decode().splitlines())
        eligible = sorted(pr for pr, item in history.items()
                          if item["date"] < report["opened"] and item["sha"] in ancestors)
        votes = {int(k): len(v) for k, v in report["votes"].items()}
        choices = sorted((p for p in eligible if votes.get(p, 0) >= 2), key=lambda p: (-votes[p], p))
        if eligible != report["eligible"] or choices != report["choices"]:
            raise ValueError(f"Changed history or vote for {issue}")
        if str(issue) in manifest["excluded"] or (i >= 6 and not choices):
            continue
        if i >= 6 and sum(r["group"] == "targeted" for r in chosen) >= 6:
            continue
        note = ranks[issue][0] if i < 6 else choices[0]
        controls = Counter(p for p in report["controlOptions"] if p != note and p not in votes)
        control = min(controls, key=lambda p: (-controls[p], p))
        if note not in eligible or control not in eligible:
            raise ValueError("Ineligible history")
        chosen.append({**report, "note": note, "unrelated": control})
    if len(chosen) != len(manifest["cases"]):
        raise ValueError("Unexpected issue count")
    for c, frozen in zip(manifest["cases"], chosen):
        if any(c[k] != frozen[k] for k in c.keys() & frozen.keys()):
            raise ValueError("Task differs from frozen selection")
        if git(repo, "rev-parse", c["fix"] + "^").decode().strip() != c["base"]:
            raise ValueError("Wrong pre-fix checkout")
    for item in history.values():
        date = git(repo, "show", "-s", "--format=%ct", item["sha"]).decode().strip()
        if int(date) != datetime.fromisoformat(item["date"].replace("Z", "+00:00")).timestamp():
            raise ValueError("Decision date disagrees with Git")


def packets(repo):
    manifest, reports, history = study()
    verify(repo, manifest, reports, history)
    cases = {c["issue"]: c for c in manifest["cases"]}
    if sorted(cases) != sorted(n for block in BLOCKS for n in block):
        raise ValueError("Incomplete block design")
    for repeat in range(1, 4):
        for block_index, block in enumerate(BLOCKS):
            order = sorted(block, key=lambda n: digest(f"{repeat}-{n}"))
            for slot in range(3):
                packet = []
                for issue in order:
                    arm = assignment(issue, repeat, slot)
                    c = cases[issue]
                    key = f"{issue}-{repeat}-{arm}"
                    note = None if arm == "none" else history[c["note" if arm == "selected" else arm]]["synopsis"]
                    source = git(repo, "show", c["base"] + ":src/click/" + c["file"]).decode().splitlines()
                    lines = [f"{i}: {source[i-1]}" for lo, hi in c["ranges"] for i in range(lo, hi + 1)]
                    task = {"id": digest(key)[:12], "file": c["file"], "report": c["problem"]}
                    if note:
                        task["history"] = note
                    task["source"] = "\n".join(lines)
                    packet.append((key, task))
                yield f"{repeat}{block_index}{slot}", packet


def prepare(repo, folder):
    folder.mkdir(parents=True, exist_ok=True)
    for number, packet in packets(repo):
        with (folder / f"packet-{number}.jsonl").open("x") as stream:
            for _, task in packet:
                print(json.dumps(task, ensure_ascii=False), file=stream)


def collect(repo, folder):
    answers = []
    for number, packet in packets(repo):
        prompts = (folder / f"packet-{number}.jsonl").read_text().splitlines()
        if [json.loads(line) for line in prompts] != [t for _, t in packet]:
            raise ValueError("Changed repair packet " + number)
        rows = json.loads((folder / f"answers-{number}.json").read_text())
        if [r["id"] for r in rows] != [t["id"] for _, t in packet]:
            raise ValueError("Missing or reordered repairs in " + number)
        for (key, task), row in zip(packet, rows):
            answers.append({"id": key, "packet": number, "edits": row["edits"],
                            "inputBytes": len(json.dumps(task, ensure_ascii=False).encode()),
                            "outputBytes": len(json.dumps(row, ensure_ascii=False).encode())})
    return "".join(json.dumps(row, ensure_ascii=False) + "\n" for row in answers)


def report(answers, grades):
    if grades["sha256"] != digest(answers) or grades["diagnostics"]:
        raise ValueError("Wrong graded batch")
    manifest, reports, _ = study()
    cases = {c["issue"]: c for c in manifest["cases"]}
    scores = {row["id"]: row for c in grades["cases"] for row in c["rows"]}
    rows = [json.loads(line) for line in answers.splitlines()]
    if len(scores) != len(rows) or set(scores) != {row["id"] for row in rows}:
        raise ValueError("Missing attempt")
    totals = {}
    by_issue = {}
    for row in rows:
        issue, _, arm = row["id"].split("-")
        group = cases[int(issue)]["group"]
        score = scores[row["id"]]
        for table, name in ((totals, group), (by_issue, issue)):
            stats = table.setdefault(name, {}).setdefault(arm, Counter())
            stats.update(attempts=1, clean=int(score["passed"]),
                         regressed=int(bool(score.get("broken"))),
                         invalid=int(score["failure"] not in ("tests", None)),
                         inputBytes=row["inputBytes"], outputBytes=row["outputBytes"])
    ranked = {r["issue"]: r["rank"] for r in manifest["rankings"]}
    return dict(sha256=grades["sha256"], totals=totals, issues=by_issue,
                coverage=sum(bool(r["choices"]) for r in reports),
                top=sum(ranked[r["issue"]][0] in r["choices"] for r in reports),
                retrieved=sum(bool(set(ranked[r["issue"]]) & set(r["choices"])) for r in reports))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("repo", type=Path)
    parser.add_argument("folder", type=Path)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--collect", action="store_true")
    mode.add_argument("--grades", type=Path)
    args = parser.parse_args()
    if args.grades:
        print(json.dumps(report(collect(args.repo, args.folder), json.loads(args.grades.read_text())),
                         indent=2, sort_keys=True))
    elif args.collect:
        print(collect(args.repo, args.folder), end="")
    else:
        prepare(args.repo, args.folder)
