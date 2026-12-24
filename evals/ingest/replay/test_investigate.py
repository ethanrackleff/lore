import hashlib
import json
import unittest
from unittest.mock import patch

from investigate import compare_patches, isolate_edit, main


class InvestigationTest(unittest.TestCase):
    def test_requires_reviewed_answers_and_primary_grades_before_replay(self):
        data = b"reviewed answers"
        digest = hashlib.sha256(data).hexdigest()
        for approved, graded, diagnostics in [
            ("different", digest, False), (digest, "different", False), (digest, digest, True)
        ]:
            args = ["investigate.py", "repo", "answers", "grades", "--reviewed-sha256", approved]
            report = json.dumps(dict(sha256=graded, diagnostics=diagnostics))
            with (patch("sys.argv", args), patch("investigate.Path.read_bytes", return_value=data),
                  patch("investigate.Path.read_text", return_value=report),
                  patch("investigate.git") as git, self.assertRaisesRegex(ValueError, "must match")):
                main()
            git.assert_not_called()

    def test_separates_passing_behavior_from_identical_files_and_counts_regressions(self):
        case = dict(base="a", fix="b", file="example.py", ranges=[[1, 1]])
        answers = {"1-1-none": dict(edits=[dict(start=1, end=1, lines=["x = 2"])]),
                   "1-1-lore": dict(edits=[dict(start=1, end=1, lines=["x = 1 + 1"])])}
        rows = [dict(id=trial, passed=True, broken=[]) for trial in answers]
        rows.append(dict(id="1-2-lore", passed=False, broken=["a", "b"]))
        with patch("investigate.git", side_effect=[b"x = 1\n", b"x = 2\n"]):
            result = compare_patches("repo", {1: case}, answers, {1: rows})
        self.assertEqual(result["none"], dict(passes=1, exact_files=1, broken_checks=0))
        self.assertEqual(result["lore"], dict(passes=1, exact_files=0, broken_checks=2))

    def test_no_diagnostic_edit_if_saved_patch_has_changed(self):
        case = dict(issue=2897, ranges=[[1, 1]])
        answers = {"2897-1-none": dict(edits=[dict(start=1, end=1, lines=["x = 1"])])}
        with patch("investigate.grade") as grade, self.assertRaisesRegex(ValueError, "one matching"):
            isolate_edit("repo", case, "x = 0\n", answers)
        grade.assert_not_called()


if __name__ == "__main__":
    unittest.main()
