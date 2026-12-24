import hashlib
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from grade import CollectionFailure, apply_edits, candidate_import_error, checks, grade, main


class BatchTest(unittest.TestCase):
    def test_study_requires_both_hash_orderings_to_pass(self):
        results = [{"a": "pass", "b": "failure"}, {"a": "failure", "b": "pass"}]
        with TemporaryDirectory() as directory, patch("grade.run_checks", side_effect=results) as run:
            scores = checks(Path(directory), {"hash_seeds": (0, 2)}, "")
            self.assertEqual(scores, {"a": "failure", "b": "failure"})
            self.assertEqual([call.args[-1] for call in run.call_args_list], [0, 2])

    def test_each_attempt_starts_from_the_same_clean_tree(self):
        def inspect(root, *_):
            self.assertEqual((root / "sibling.py").read_text(), "original")
            (root / "sibling.py").write_text("modified")

        with TemporaryDirectory() as directory, patch("grade.run_checks", inspect):
            root = Path(directory)
            (root / "sibling.py").write_text("original")
            for _ in range(2):
                checks(root, {}, "")

    def ids(self, conditions):
        return [f"{issue}-{repeat}-{condition}" for issue in (2939, 3458, 3572)
                for repeat in (1, 2, 3) for condition in conditions]

    def run_batch(self, ids, *flags):
        data = b"".join(json.dumps(dict(id=i, edits=[])).encode() + b"\n" for i in ids)
        argv = ["grade.py", "repo", "answers", "--reviewed-sha256",
                hashlib.sha256(data).hexdigest(), *flags]
        with (patch("sys.argv", argv), patch("grade.Path.read_bytes", return_value=data),
              patch("grade.git", return_value=b"pass\n"), patch("builtins.print"),
              patch("grade.grade", return_value={}) as score):
            main()
        return [[row["id"] for row, _, _ in call.args[3]] for call in score.call_args_list]

    def test_complete_batches_require_their_own_mode(self):
        for conditions, flags in [(("none", "lore", "ideal"), ["--vault"]),
                                  (("none", "unrelated", "relevant"), [])]:
            ids = self.ids(conditions)
            self.assertEqual(self.run_batch(ids, *flags), [ids[:9], ids[9:18], ids[18:]])
            with self.assertRaisesRegex(ValueError, "complete set"):
                self.run_batch(ids, *([] if flags else ["--vault"]))

    def test_vault_rejects_incomplete_duplicate_or_mixed_attempts(self):
        ids = self.ids(("none", "lore", "ideal"))
        for batch in [ids[:-1], ids[:-1] + [ids[0]], ids[:-1] + ["3572-3-relevant"]]:
            with self.assertRaisesRegex(ValueError, "complete set"):
                self.run_batch(batch, "--vault")


class StudyTest(unittest.TestCase):
    case = dict(issue=12, base="base", fix="fix", file="core.py", red=1, ranges=[[1, 2]])

    def test_expanded_diagnostics_only_check_targeted_issues(self):
        cases = [dict(self.case, group="ordinary"), dict(self.case, group="targeted", issue=34)]
        argv = ["grade.py", "repo", "--expanded", "--controls", "--diagnostics"]
        with (patch("sys.argv", argv), patch("builtins.print"),
              patch("grade.Path.read_text", return_value=json.dumps({"cases": cases})),
              patch("grade.git", return_value=b"pass\n"), patch("grade.grade", return_value={}) as score):
            main()
            score.assert_called_once()
            self.assertEqual(score.call_args.args[-1], "test_34")
            self.assertTrue(score.call_args.kwargs["study"])

    def test_each_study_requires_its_own_conditions(self):
        fields = {"calibration": [dict(self.case, issue=11)], "cases": [self.case]}
        for flag, issue, arms in [
            ("--calibration", 11, ["none"]),
            ("--prospective", 12, ["none", "lore"]),
            ("--expanded", 12, ["none", "unrelated", "selected"]),
            ("--contrast", 12, ["none", "unrelated", "selected"]),
            ("--formats", 12, ["none", "unrelated", "original", "prose", "structured"]),
        ]:
            ids = [f"{issue}-{i}-{arm}" for i in range(1, 4) for arm in arms]
            data = b"".join(json.dumps(dict(id=i, edits=[])).encode() + b"\n" for i in ids)
            argv = ["grade.py", "repo", "answers", flag, "--reviewed-sha256", hashlib.sha256(data).hexdigest()]
            with (patch("sys.argv", argv), patch("grade.Path.read_bytes", return_value=data) as read,
                  patch("grade.Path.read_text", return_value=json.dumps(fields)),
                  patch("grade.git", return_value=b"pass\n"), patch("builtins.print"),
                  patch("grade.grade", return_value={}) as score):
                main()
                self.assertTrue(score.call_args.kwargs["study"])
                self.assertEqual([r["id"] for r, _, _ in score.call_args.args[3]], ids)
                read.return_value = data.replace(f"{issue}-1-none".encode(), b"99-1-none")
                argv[-1] = hashlib.sha256(read.return_value).hexdigest()
                with self.assertRaisesRegex(ValueError, "complete set"):
                    main()

    def test_prospective_controls_and_review_digest(self):
        ids = [f"12-{i}-{arm}" for i in (1, 2, 3) for arm in ("none", "lore")]
        data = b"".join(json.dumps(dict(id=i, edits=[])).encode() + b"\n" for i in ids)
        argv = ["grade.py", "repo", "--prospective", "--controls"]
        with (patch("sys.argv", argv), patch("grade.Path.read_bytes", return_value=data) as read,
              patch("grade.Path.read_text", autospec=True, return_value=json.dumps({"cases": [self.case]})) as manifest,
              patch("grade.git", return_value=b"pass\n"), patch("builtins.print"),
              patch("grade.grade", return_value={}) as score):
            main()
            read.assert_not_called()
            self.assertEqual(manifest.call_args.args[0].name, "prospective.json")
            self.assertTrue(score.call_args.kwargs["study"])
            self.assertEqual(score.call_args.args[3], [])
            score.reset_mock()
            argv[2:] = ["answers", "--prospective"]
            main()
            score.assert_not_called()
            argv.extend(["--reviewed-sha256", "wrong"])
            with self.assertRaisesRegex(ValueError, "changed since review"):
                main()
            score.assert_not_called()

    def test_controls_run_in_manifest_order_without_loading_answers(self):
        cases = [dict(self.case, issue=i) for i in (4, 3, 2, 1, 5)]
        argv = ["grade.py", "repo", "--study", "--controls"]

        def score(repo, case, original, attempts, probe, *, study):
            self.assertTrue(study)
            self.assertEqual(attempts, [])
            return case["issue"]

        with (patch("sys.argv", argv), patch("grade.Path.read_bytes") as read,
              patch("grade.Path.read_text", return_value=json.dumps({"cases": cases})),
              patch("grade.git", return_value=b"pass\n"), patch("builtins.print") as output,
              patch("grade.grade", side_effect=score)):
            main()
        read.assert_not_called()
        report = json.loads(output.call_args.args[0])
        self.assertEqual(report["cases"], [4, 3, 2, 1, 5])
        self.assertIsNone(report["sha256"])

    def test_study_requires_three_vault_repeats_and_reviewed_answers(self):
        ids = [f"12-{i}-{c}" for i in (1, 2, 3) for c in ("none", "lore", "ideal")]
        data = b"".join(json.dumps(dict(id=i, edits=[])).encode() + b"\n" for i in ids)
        argv = ["grade.py", "repo", "answers", "--study"]
        with (patch("sys.argv", argv), patch("grade.Path.read_bytes", return_value=data) as read,
              patch("grade.Path.read_text", return_value=json.dumps({"cases": [self.case]})),
              patch("grade.git", return_value=b"pass\n"), patch("builtins.print"),
              patch("grade.grade", return_value={}) as score):
            main()
            score.assert_not_called()
            argv.extend(["--reviewed-sha256", "wrong"])
            with self.assertRaisesRegex(ValueError, "changed since review"):
                main()
            argv[-1] = hashlib.sha256(data).hexdigest()
            main()
            self.assertEqual([r["id"] for r, _, _ in score.call_args.args[3]], ids)
            self.assertTrue(score.call_args.kwargs["study"])
            read.return_value = data.replace(b"12-1-lore", b"12-1-unrelated")
            argv[-1] = hashlib.sha256(read.return_value).hexdigest()
            with self.assertRaisesRegex(ValueError, "complete set"):
                main()

    def test_reject_controls_when_model_answers_are_provided(self):
        for extra in (["answers", "--study"], ["--study", "--reviewed-sha256", "abc"], []):
            with (patch("sys.argv", ["grade.py", "repo", "--controls", *extra]),
                  patch("sys.stderr"), self.assertRaises(SystemExit)):
                main()

    def test_cache_unique_sources_and_keep_each_attempt_id(self):
        attempts = [({"id": name}, code, None) for name, code in
                    (("a", "ok"), ("b", "bad"), ("c", "ok"), ("d", "bad"))]
        base = {"regression": "failure", "existing": "pass"}
        reference = dict.fromkeys(base, "pass")
        with (patch("grade.git", side_effect=[b"pyproject.toml", b"", b"docs/conf.py", b"fixed"]),
              patch("grade.snapshot") as archive,
              patch("grade.checks", side_effect=[base, reference, reference, CollectionFailure()]) as run):
            result = grade("repo", self.case, "original", attempts, study=True)
        self.assertEqual(run.call_count, 4)
        self.assertEqual(archive.call_args_list[0].args[3:],
                         ("src/click", "pyproject.toml", "docs/conf.py"))
        self.assertEqual([(r["id"], r["passed"], r["failure"]) for r in result["rows"]],
                         [("a", True, None), ("b", False, "collection"),
                          ("c", True, None), ("d", False, "collection")])

    def test_historical_checkout_with_only_setup_cfg(self):
        with (patch("grade.git", side_effect=[b"", b"setup.cfg", b"", b"fixed"]),
              patch("grade.snapshot") as archive,
              patch("grade.checks", side_effect=[{"a": "failure", "b": "pass"},
                                                 {"a": "pass", "b": "pass"}])):
            grade("repo", self.case, "original", [], study=True)
        self.assertEqual(archive.call_args_list[0].args[3:], ("src/click", "setup.cfg"))

    def test_infrastructure_and_control_failures_are_fatal(self):
        base = {"regression": "failure", "existing": "pass"}
        reference = dict.fromkeys(base, "pass")
        for results in ([CollectionFailure()], [base, reference, RuntimeError("I/O failure")]):
            with (patch("grade.git", return_value=b""), patch("grade.snapshot"),
                  patch("grade.checks", side_effect=results), self.assertRaises(RuntimeError)):
                grade("repo", self.case, "original", [({"id": "a"}, "patch", None)], study=True)

    def test_import_error_requires_a_trace_from_the_edited_file(self):
        output = b"ERROR collecting tests/a.py\nsrc/click/core.py:3: in <module>\nE  NameError: missing"
        result = subprocess.CompletedProcess([], 2, stdout=output)
        self.assertTrue(candidate_import_error(result, "core.py"))
        self.assertFalse(candidate_import_error(result, "types.py"))
        result.stdout += b"\nPermissionError: temp directory"
        self.assertFalse(candidate_import_error(result, "core.py"))
        result.stdout = (b"ImportError while loading conftest\n"
                         b"ImportError: cannot import name 'Context' from 'click.core' "
                         b"(/tmp/src/click/core.py)")
        self.assertTrue(candidate_import_error(result, "core.py"))


class EditTest(unittest.TestCase):
    def test_original_line_numbering(self):
        source = "x = 1\ny = 2\nz = 3\n"
        edits = [
            dict(start=1, end=1, lines=[]),
            dict(start=3, end=3, lines=["z = 4", "q = z"]),
        ]
        self.assertEqual(apply_edits(source, [[1, 1], [3, 3]], edits),
                         "y = 2\nz = 4\nq = z\n")

    def test_invalid_edits(self):
        edit = dict(start=1, end=1, lines=["pass"])
        for changes in [
            [edit, edit],
            [dict(edit, start=False)],
            [dict(edit, end=2)],
            [dict(edit, path="tests")],
            [dict(edit, lines=["x\ny"])],
            [dict(edit, lines=["def"])],
            [],
        ]:
            with self.assertRaises((ValueError, SyntaxError)):
                apply_edits("pass\npass\n", [[1, 1]], changes)


if __name__ == "__main__":
    unittest.main()
