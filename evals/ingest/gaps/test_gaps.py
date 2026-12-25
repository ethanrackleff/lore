import copy
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from prepare import BASE, excerpt, load, matched
from challenge import inject
from evaluate import fingerprint, run
from protect import checks, selected
from score import earned, reduce_cases, summary


class ComparisonTest(unittest.TestCase):
    def test_only_decision_differs_within_pair(self):
        row = dict(api="field", decision="example decision")
        jobs = list(matched("attrs/1", row, "source", "upstream test"))
        self.assertEqual(len(jobs), 6)
        for plain, memory in zip(jobs[::2], jobs[1::2]):
            first, second = plain["body"], memory["body"].copy()
            self.assertIn("upstream test", first["input"])
            self.assertNotIn("example decision", first["input"])
            self.assertIn("example decision", second["input"])
            second["input"] = second["input"].replace(
                "\nDecision from earlier engineering work:\nexample decision", "")
            self.assertEqual(first, second)

    def test_named_test_excludes_adjacent_code(self):
        code = "class C:\n    @mark\n    def test_a(self): pass\n    def test_b(self): pass"
        self.assertEqual(excerpt(code, "C.test_a"), "@mark\ndef test_a(self): pass")
        with self.assertRaises(ValueError):
            excerpt(code, "C")

    def test_ambiguous_or_out_of_scope_edits_are_rejected(self):
        with TemporaryDirectory() as name:
            root = Path(name)
            source = root / "more_itertools/more.py"
            source.parent.mkdir()
            source.write_text("x = 1\ny = 1")
            fault = dict(file="more_itertools/more.py", old="1", new="2")
            with self.assertRaises(ValueError):
                inject(root, "more", fault)
            with self.assertRaises(ValueError):
                inject(root, "more", dict(fault, file="more_itertools/../tests/test.py"))
            inject(root, "more", dict(fault, old="x = 1", new="x = 2"))
            self.assertEqual(source.read_text(), "x = 2\ny = 1")

    def test_probe_can_resolve_its_own_imported_names(self):
        def local(repo, rev, root, paths):
            package = root / "src/attr"
            package.mkdir(parents=True)
            (package / "__init__.py").write_text("")
        script = ("from typing import List, get_type_hints\n"
                  "class Record:\n    values: 'List[int]'\n"
                  "assert get_type_hints(Record)['values'] == List[int]")
        with patch.object(sys.modules["execute"], "_snapshot", side_effect=local):
            self.assertEqual(run(Path("."), "attrs", "a" * 40, {"alias": script}), {"alias": "pass"})

    def test_count_once_excluding_upstream_and_already_failing_checks(self):
        old = {"witness": "pass", "gaps/more/1/history/1": "pass",
               "gaps/more/1/history/2": "pass", "gaps/more/1/tests/1": "exception"}
        case = dict(clean=old, changed=dict.fromkeys(old, "assertion"))
        control = dict(errors=0, failed=0, xpassed=0)
        score = reduce_cases({"more/1": case}, {"more/1": control})
        self.assertEqual(score["covered"]["history"], ["more/1"])
        self.assertEqual(score["covered"]["tests"], [])
        self.assertIsNone(earned(case, dict(control, failed=1)))
        with self.assertRaises(ValueError):
            earned(case, dict(control, errors=1))
        with self.assertRaises(ValueError):
            earned(dict(case, changed=old), control)

    def test_recreate_initial_freeze_and_published_summary(self):
        suite = load(BASE / "suite.json")
        correction = load(BASE / "recheck.json")
        result = load(BASE / "results.json")
        expected = result.pop("summary")
        self.assertEqual(expected, summary(suite, **result, recheck=correction))
        first = copy.deepcopy(suite)
        for k, status in correction["first_outcomes"].items():
            first["outcomes"][k] = status
            del first["tests"][k]
        self.assertEqual(fingerprint(first), correction["initial"])
        self.assertEqual(fingerprint(suite), correction["corrected"])
        result["releases"].pop()
        with self.assertRaises(ValueError):
            summary(suite, **result, recheck=correction)

    def test_guard_selection_uses_no_later_releases(self):
        data = load(BASE / "results.json")
        del data["releases"], data["summary"]
        self.assertEqual(selected("more", data, 368), {"more/368": "gaps/more/368/history/3"})
        self.assertNotIn("more/488", selected("more", data))
        self.assertEqual((BASE / "partition_stream.py").read_text(), checks("more", 368)["more/368"])
