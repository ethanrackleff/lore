"""Export issue-level counts without provider replies or private vault fields."""

import json
from pathlib import Path
import sys

from grade import load
from report import report


if __name__ == "__main__":
    root = Path(sys.argv[1])
    results = report(root, ["pilot", "extension"])
    audit = load(root, "audit")
    for row in results["rows"]:
        row["reference_checks"] = sum(v == "pass" for v in load(root, "controls")[row["id"]]["fix"].values())
        row["original_failures"] = sum(v == "failure" for v in load(root, "controls")[row["id"]]["base"].values())
    if sum(r["usdMicros"] for r in results["usage"].values()) != audit["stats"]["charged"]:
        raise ValueError("Results disagree with usage journal")
    print(json.dumps({"audit": audit, "usage": results["usage"], "issues": results["rows"]}, indent=2))
