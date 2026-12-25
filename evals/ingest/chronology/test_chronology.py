import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from check import select
from freeze import build
from generate import HERE, TARGETS, requests
from replay import read_suite, releases


class TimelineTests(unittest.TestCase):
    def test_public_suite_and_transitions_reconcile(self):
        evidence = json.loads((HERE / "results.json").read_text())
        suite = read_suite(HERE / "suite.json", evidence["suite"])
        self.assertEqual(len(suite["outcomes"]), 306)
        changed = set()
        for release in evidence["releases"]:
            self.assertFalse(release["upstream"]["errors"] or release["upstream"]["failed"])
            self.assertLessEqual(set(release["failures"]), set(select(suite, release["project"])))
            changed.update(release["failures"])
        self.assertEqual(changed, {key for row in evidence["transitions"] for key in row["after"]})
        for arm, counts in evidence["summary"].items():
            names = {key for project in TARGETS for key in select(suite, project, arm)}
            self.assertEqual(len(names), counts["admission"]["pass"])
            self.assertEqual(len(names.intersection(changed)), counts["changed"])
        jinja = select(suite, "jinja", "history", 1086)
        self.assertEqual(set(jinja), {"chronology/jinja/1086/history/2"})
        for control in evidence["positive_controls"].values():
            before, introduced, broken, fixed = control["boundaries"]
            self.assertEqual(before["witness"], "pass")
            self.assertIn(introduced["witness"], {"exception", "assertion"})
            self.assertEqual(introduced["witness"], broken["witness"])
            self.assertEqual(fixed["witness"], "pass")
            self.assertEqual(set(broken["failures"]) - set(fixed["failures"]), set())

    def test_same_source_and_tasks_in_each_pair(self):
        jobs = list(requests("click", "252", "public excerpt", "verified note"))
        self.assertEqual(len(jobs), 6)
        for left, right in zip(jobs[:3], jobs[3:]):
            a, b = left["body"].copy(), right["body"].copy()
            self.assertNotIn("verified note", a["input"])
            self.assertIn("Return JSON.", b["input"])
            b["input"] = b["input"].replace("\nPrior engineering decision to preserve:\nverified note", "")
            self.assertEqual(a, b)
            self.assertFalse(a["store"])
            self.assertEqual(a["tools"], [])

    def test_freeze_rejects_flaky_missing_and_tampered_tests(self):
        assignments = [dict(id=q["id"], status="completed", answer={"code": "assert 1"})
                       for name, target in TARGETS.items() for pr in target["symbols"]
                       for q in requests(name, pr, "", "")]
        raw = json.dumps(assignments).encode()
        audit = {"answers": hashlib.sha256(raw).hexdigest()}
        unstable = assignments[0]["id"]
        with patch("freeze.run") as run:
            def outcomes(repo, project, rev, tests):
                self.assertEqual(rev, TARGETS[project]["revision"])
                return {k: "exception" if k == unstable and run.call_count == 2 else "pass"
                        for k in tests}
            run.side_effect = outcomes
            data = build(dict.fromkeys(TARGETS), raw, audit)
            self.assertEqual(data["outcomes"][unstable], "unstable")
            self.assertNotIn(unstable, data["tests"])
            with self.assertRaises(ValueError):
                build({}, b"[]", {"answers": hashlib.sha256(b"[]").hexdigest()})
            with self.assertRaises(ValueError):
                build({}, raw + b" ", audit)
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / "tests.json"
            path.write_text(json.dumps(data))
            expected = hashlib.sha256(path.read_bytes()).hexdigest()
            self.assertEqual(read_suite(path, expected), data)
            path.write_text("{}")
            with self.assertRaises(ValueError):
                read_suite(path, expected)

    def test_release_selection_filters_earlier_and_prerelease_tags(self):
        def response(repo, command, *args):
            if command == "tag":
                self.assertEqual(args, ("--contains", "cutoff"))
                return "1.2.3\n1.2.2\n1.4.0rc1\n1.3.0"
            if command == "rev-parse":
                return "cutoff" if args[0].startswith("1.2.3") else "next"
            return "100" if args[-1] == "cutoff" else "200"
        with patch("replay.git", side_effect=response):
            rows = releases(None, {"release": "1.2.3", "revision": "cutoff"})
            self.assertEqual([row["tag"] for row in rows], ["1.2.3", "1.3.0"])
