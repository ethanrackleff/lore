import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from plan import ARMS, BEHAVIOR, digest, matched
from study import admissible, read_suite, tags


class PreventionTests(unittest.TestCase):
    def test_each_factor_changes_only_its_assigned_input(self):
        target = dict(api="example", pr=1, decision="known decision", evidence="secret")
        jobs = list(matched("attrs", target, "some cutoff source"))
        self.assertEqual(len(set(r["id"] for r in jobs)), 12)
        for i in range(3):
            bodies = {arm: jobs[3*n+i]["body"].copy() for n, arm in enumerate(ARMS)}
            for arm, body in bodies.items():
                self.assertNotIn("secret", body["input"])
                self.assertIn("some cutoff source", body["input"])
                self.assertEqual("known decision" in body["input"], arm in {"memory", "both"})
                self.assertEqual(BEHAVIOR in body["instructions"], arm in {"behavior", "both"})
                self.assertFalse(body["store"])
                self.assertEqual(body["tools"], [])
            self.assertEqual(bodies["both"]["input"], bodies["memory"]["input"])
            self.assertEqual(bodies["behavior"]["input"], bodies["plain"]["input"])

    def test_guard_rejects_infinite_sources_and_allows_range_count(self):
        self.assertEqual(admissible("import itertools as it\nassert it.count()", "more"), "restricted")
        self.assertEqual(admissible("from itertools import cycle\nassert cycle([1])", "more"), "restricted")
        self.assertEqual(admissible("import more_itertools as m\nassert m.numeric_range(3).count(1)", "more"), "ready")
        self.assertEqual(admissible("import attr\nassert attr.s", "attrs"), "ready")
        self.assertEqual(admissible("import attr\nassert attr.s", "more"), "restricted")

    def test_guard_rejects_a_different_suite(self):
        with TemporaryDirectory() as tmp:
            p = Path(tmp) / "suite.json"
            p.write_text(json.dumps({"outcomes": {"item": "pass"}, "tests": {}, "decisions": {}}))
            with self.assertRaisesRegex(ValueError, "Admission"):
                read_suite(p, digest(p.read_bytes()))
            with self.assertRaisesRegex(ValueError, "modified"):
                read_suite(p, "0"*64)

    def test_only_descendant_stable_releases_are_used(self):
        def query(repo, operation, *args):
            if operation == "tag":
                self.assertEqual(args, ("--contains", "cut"))
                return "v9.0.0\nv8.0.1\nv8.1.0b1\nv8.0.0"
            return "cut" if args[-1].startswith("v8.0.1") else "next"
        with patch("study.git", side_effect=query), patch.dict("study.CUT", more=("v8.0.1", "cut")):
            self.assertEqual(tags(".", "more"), [("v8.0.1", "cut"), ("v9.0.0", "next")])

class EvidenceTests(unittest.TestCase):
    def test_summary_is_reproducible_without_raw_answers(self):
        from plan import HERE, load
        from report import score
        evidence = load(HERE / "results.json")
        suite = read_suite(HERE / "suite.json", evidence["suite"])
        fresh = score(suite, evidence["history"], load(HERE / "adjudication.json"), evidence["releases"])
        for name, values in fresh.items():
            self.assertEqual(values, evidence[name])
        self.assertEqual([fresh["conditions"][k]["decisions"] for k in ARMS], [6, 21, 3, 22])
        self.assertEqual(len(fresh["verified"]), 125)
        self.assertTrue(all("/click/" not in key for key in fresh["verified"]))

    def test_guard_selection_cannot_use_later_outcomes(self):
        from guard import guards
        self.assertEqual(len(guards("attrs", "both")), 11)
        self.assertEqual(len(guards("more", "both")), 11)
        self.assertIn("prevention/more/509/both/1", guards("more", "both", 509))
        self.assertEqual(guards("attrs", "both", 760), {})
        self.assertEqual(len(guards("attrs", "both", every=True)), 29)

    def test_click_example_is_the_unchanged_frozen_test(self):
        from plan import HERE, load
        from trace import CLICK
        suite = load(HERE / "suite.json")
        example = (HERE / "examples/click_paired_flag.py").read_text()
        self.assertEqual(example.strip(), suite["tests"][CLICK]["code"].strip())
        transitions = [r["changes"][CLICK] for r in load(HERE / "results.json")["traces"]
                       if CLICK in r["changes"]]
        self.assertEqual(transitions, [["exception", "pass"], ["pass", "assertion"], ["assertion", "pass"]])
