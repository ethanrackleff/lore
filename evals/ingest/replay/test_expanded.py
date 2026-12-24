from collections import Counter
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import unittest
from unittest.mock import patch

import expanded


class ExpandedTest(unittest.TestCase):
    def test_balanced_design_and_unique_masked_ids(self):
        manifest, reports, history = expanded.study()
        self.assertEqual(len(history), 39)
        self.assertEqual(sum(len(r["eligible"]) for r in reports), 406)
        self.assertEqual(sum(bool(r["choices"]) for r in reports), 18)
        self.assertEqual(Counter(c["group"] for c in manifest["cases"]),
                         {"targeted": 6, "ordinary": 5})
        with patch("expanded.verify"), patch("expanded.git", return_value=b"source\n" * 3500):
            assignments = list(expanded.packets("repo"))
        self.assertEqual(len(assignments), 27)
        seen, counts = set(), Counter()
        for _, batch in assignments:
            issues = set()
            for key, row in batch:
                issue, repeat, arm = key.split("-")
                self.assertNotIn(issue, issues)
                issues.add(issue)
                self.assertNotIn(row["id"], seen)
                seen.add(row["id"])
                self.assertEqual("history" in row, arm != "none")
                counts[issue, repeat, arm] += 1
        self.assertEqual(len(counts), 99)
        self.assertEqual(set(counts.values()), {1})

    def test_requires_unchanged_prompts_and_answer_ids(self):
        packet = [("1-1-none", {"id": "abc"})]
        with TemporaryDirectory() as folder, patch("expanded.packets", return_value=[("100", packet)]):
            path = Path(folder)
            expanded.prepare(None, path)
            (path / "answers-100.json").write_text(json.dumps([{"id": "wrong", "edits": []}]))
            with self.assertRaisesRegex(ValueError, "reordered"):
                expanded.collect(None, path)
            (path / "packet-100.jsonl").write_text("{}\n")
            with self.assertRaisesRegex(ValueError, "Changed"):
                expanded.collect(None, path)
