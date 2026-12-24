from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import contrast


class ContrastTest(unittest.TestCase):
    def test_control_directions(self):
        controls = {"base": ["assertion", "pass"], "fix": ["pass", "pass"],
                    "good": ["pass", "pass"], "other": ["pass", "assertion"]}
        self.assertTrue(contrast.validate(controls))
        for key in controls:
            for index in (0, 1):
                result = list(controls[key])
                result[index] = "error"
                self.assertFalse(contrast.validate({**controls, key: result}))
        self.assertFalse(contrast.validate({**controls, "other": controls["good"]}))

    def test_checks_distinguish_failed_assertions_from_execution_errors(self):
        with TemporaryDirectory() as folder:
            self.assertEqual(contrast.check(Path(folder), "assert True"), "pass")
            self.assertEqual(contrast.check(Path(folder), "assert False"), "assertion")
            self.assertEqual(contrast.check(Path(folder), "raise ValueError()"), "error")

    def test_answer_digest_required_before_execution(self):
        with TemporaryDirectory() as folder:
            file = Path(folder) / "responses.jsonl"
            file.write_text("{}\n")
            with patch("sys.argv", ["contrast.py", "repo", "--answers", str(file)]), \
                    patch("contrast.evaluate") as evaluate, patch("sys.stderr"):
                with self.assertRaises(SystemExit):
                    contrast.main()
                evaluate.assert_not_called()
