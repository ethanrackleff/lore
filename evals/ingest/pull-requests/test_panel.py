import unittest
from unittest.mock import patch

from report import change, compare, status
from prepare import CUT, HERE, inventory, load, matched
from check import FROZEN, choose
from cohort import integration_base, intermediate
from freeze import verify
from overlap import symbol
from probe import screen
from replay import revisions, stages


class StudyTest(unittest.TestCase):
    def test_matching_keeps_code_and_example_constant(self):
        jobs = list(matched("markdown/01", dict(api="target", decision="historical reason"),
                            "source text", "maintainer example"))
        self.assertEqual(len(jobs), 6)
        for j, (a, b) in enumerate(zip(jobs[::2], jobs[1::2]), 1):
            plain, other = a["body"], b["body"].copy()
            self.assertIn("source text", plain["input"])
            self.assertNotIn("historical reason", plain["input"])
            self.assertEqual("maintainer example" in plain["input"], j == 3)
            self.assertIn("historical reason", other["input"])
            other["input"] = other["input"].replace("\nPast decision:\nhistorical reason", "")
            self.assertEqual(plain, other)
            self.assertFalse(plain["store"])
            self.assertEqual(plain["tools"], [])

    def test_screen_rejects_system_access_and_empty_probes(self):
        self.assertEqual(screen("import os\nassert os.getcwd()", "markdown"), "restricted")
        self.assertEqual(screen("import markdown", "markdown"), "invalid")
        self.assertEqual(screen("import markdown\nassert markdown.markdown('ok')", "markdown"), "ready")

    def test_shared_ancestor_cannot_be_replayed_as_part_of_rebase(self):
        with patch("cohort.has", return_value=True), patch("cohort.patch_id", return_value=["same"]), \
             patch("cohort.git", side_effect=["head\nshared", "s", "s"]):
            self.assertEqual(integration_base(None, {"head": "head", "merge": "rebased"},
                                              ["shared"], "shared"), ("shared", 1))

    def test_reused_branch_skips_already_counted_commit(self):
        cutoff = CUT["packaging"][1]
        with patch("cohort.has", return_value=True), patch("cohort.files", return_value=["file"]), \
             patch("cohort.git", side_effect=["branch", cutoff, "seen\nnew\nhead", "new parent", cutoff]):
            row = intermediate(None, "packaging", dict(base="base", head="head"), {"seen"})
            self.assertEqual((row["base"], row["revision"]), ("parent", "new"))

    def test_scope_excludes_formatting_and_missing_symbols(self):
        self.assertEqual(symbol("def a(): return 1", "a"), symbol("def a():\n    return 1", "a"))
        self.assertNotEqual(symbol("def a(): return 1", "a"), symbol("def a(): return 2", "a"))
        self.assertIsNone(symbol("def a(): pass", "b"))

    def test_only_new_failures_count(self):
        self.assertEqual(change({"old": "exception"}, {"old": "assertion", "x": "assertion"}), ["x"])
        self.assertEqual(status({"collection_error": "test.py"}), "collection_error")
        with self.assertRaises(ValueError):
            status(dict(passed=10, failed=1, errors=0, xpassed=0, returncode=0))

    def test_held_out_examples_are_separate(self):
        suite = load(HERE / "suite.json")
        verify(suite, FROZEN)
        self.assertEqual(len(inventory()), 40)
        for project in CUT:
            examples = choose(project, "examples")
            self.assertEqual(len(examples), 2)
            self.assertFalse(set(examples.values()).intersection(suite["tests"].values()))
        suite["tests"].pop(next(iter(suite["tests"])))
        with self.assertRaises(ValueError):
            verify(suite, FROZEN)

    def test_published_counts_recompute_and_missing_results_fail(self):
        panel, suite = load(HERE / "cohort.json"), load(HERE / "suite.json")
        evidence = load(HERE / "results.json")
        summary = evidence.pop("summary")
        self.assertEqual(len(list(stages(panel))), 200)
        self.assertEqual(len(revisions(panel)), 259)
        self.assertEqual(summary, compare(panel, suite, **evidence))
        evidence["snapshots"].pop(next(iter(evidence["snapshots"])))
        with self.assertRaises(ValueError):
            compare(panel, suite, **evidence)
