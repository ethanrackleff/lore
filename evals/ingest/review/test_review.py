import unittest

from grade import admissible, affected_units
from controls import validate
from pair import choose
from report import contrast, issue, summary


class ReviewTests(unittest.TestCase):
    def test_separation_requires_explicit_clearance_of_reference(self):
        base = dict(caught=0, usable=2, review_caught=2, review_alarm=0, alarm=0)
        row = dict(state="survived", none=dict(base, review_clear=1),
                   history=dict(base, review_clear=2))
        counts = summary([row])["counts"]
        self.assertEqual(counts["none"]["review_separated"], 0)
        self.assertEqual(counts["history"]["review_separated"], 1)

    def test_locality_includes_nested_functions_and_excludes_neighbors(self):
        source = "def one():\n    def sub(): return 1\n    return sub()\ndef two(): return 2"
        first = affected_units(source, source.replace("return 1", "return 3"))
        self.assertEqual(first, affected_units(source, source.replace("return sub()", "return 4")))
        self.assertTrue(first.isdisjoint(affected_units(source, source.replace("return 2", "return 5"))))

    def test_control_requires_reproduction_and_stable_skips(self):
        c = {"id": "test"}
        base = {"one": "failure", "two": "skipped"}
        fixed = {"one": "pass", "two": "skipped"}
        self.assertEqual(validate(c, base, fixed)["fix"], fixed)
        with self.assertRaises(ValueError):
            validate(c, fixed, fixed)
        with self.assertRaises(ValueError):
            validate(c, base, {"one": "pass", "two": "pass"})

    def test_check_screening(self):
        self.assertEqual(admissible(""), "abstain")
        self.assertEqual(admissible("import click"), "invalid")
        self.assertEqual(admissible("import os\nassert True"), "restricted")
        self.assertEqual(admissible("assert open('x')"), "restricted")
        self.assertEqual(admissible("import click\nassert click.echo('hello') is None"), "ready")

    def test_first_verified_survivor_wins(self):
        self.assertEqual(choose(["caught", "survived", "survived"]), 2)
        self.assertEqual(choose(["invalid", "caught", "unverified"]), 2)
        self.assertIsNone(choose(["invalid", "unverified", "suite_error"]))

    def test_reference_failure_cannot_receive_detection_credit(self):
        c = dict(id="test", prior=None, rank=[], wave="pilot", repo="click", group="ordinary")
        grades, reviews = {}, {}
        truth = dict(choice=1, attempts=["survived"], grades={}, labels={"a":"reference","b":"variant"})
        for arm in ("none", "history"):
            for n in (1,2,3):
                key = f"test/check/single/{arm}/{n}"
                grades[key] = [["pass","pass"],["pass","exception"],["assertion","pass"]][n-1]
                truth["grades"][key] = ["assertion"]
                for token in truth["labels"]:
                    reviews[f"test/review/{token}/{arm}/{n}"] = dict(
                        status="completed", answer={"flag": token == "a"})
        result = issue(c, grades, truth, reviews, {})
        self.assertEqual(result["none"]["caught"], 1)
        self.assertEqual(result["history"]["alarm"], 1)
        self.assertEqual(result["history"]["review_alarm"], 3)
        self.assertEqual(contrast([result], "caught")["points"], 0)
