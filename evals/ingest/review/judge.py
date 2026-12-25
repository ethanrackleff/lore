"""Mask the conditions while checking the substance of review warnings."""

from hashlib import sha256
import json
from pathlib import Path
import sys

from grade import load, save


def packets(folder, wave):
    cases = {c["id"]: c for c in load(folder, "frozen")}
    truth = load(folder, wave + "-truth")
    proposals = {}
    for i in range(1, 4):
        name = f"{wave}-variant-{i}-answers"
        if (folder / (name + ".json")).exists():
            for row in load(folder, name):
                proposals[row["id"].split("/")[0], i] = row["answer"]
    entries = []
    for row in load(folder, wave + "-review-answers"):
        key, _, token, _, _ = row["id"].split("/")
        answer = row.get("answer") or {}
        if answer.get("flag") is not True or truth[key]["labels"][token] != "variant":
            continue
        variant = proposals[key, truth[key]["choice"]]
        entries.append(dict(id=sha256(row["id"].encode()).hexdigest()[:12],
                            issue=key, report=cases[key]["problem"],
                            old=variant["old"], new=variant["new"],
                            witness=variant["code"], warning=answer.get("reason")))
    return sorted(entries, key=lambda r: r["id"])


if __name__ == "__main__":
    directory, wave = Path(sys.argv[1]), sys.argv[2]
    rows = packets(directory, wave)
    save(directory, wave + "-masked", rows)
    print(len(rows), "warnings on verified defects")
