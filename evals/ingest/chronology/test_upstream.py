import io
import json
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import patch
from zipfile import ZipFile

import upstream


class UpstreamTest(unittest.TestCase):
    def test_separates_expected_failures_errors_and_failure_ids(self):
        failure = SimpleNamespace(nodeid="tests/test_a.py::bad", longrepr="AssertionError\ndetail")
        error = SimpleNamespace(nodeid="tests/test_b.py::broken", longrepr="ImportError")
        stats = dict(passed=[1], xfailed=[1], skipped=[1, 2], failed=[failure], error=[error])
        with patch("importlib.metadata.version", return_value="test"), patch.object(
            Path, "write_text"
        ) as write:
            upstream.pytest_terminal_summary(SimpleNamespace(stats=stats))
        result = json.loads(write.call_args.args[0])
        self.assertEqual((result["passed"], result["skipped"], result["xfailed"]), (1, 2, 1))
        self.assertEqual(result["failure_ids"], [failure.nodeid])
        self.assertEqual(result["error_ids"], [error.nodeid])
        self.assertEqual(result["failure_reasons"], {"AssertionError": 1, "ImportError": 1})

    def test_rejects_unpinned_revisions_and_unknown_projects(self):
        for project, revision in (("jinja", "HEAD"), ("click", "A" * 40), ("other", "a" * 40)):
            with self.assertRaises(ValueError):
                upstream.run(Path("."), project, revision)

    def test_offline_snapshot_and_diagnostic_are_separate(self):
        revision = "a" * 40
        archive = io.BytesIO()
        with ZipFile(archive, "w") as files:
            files.writestr("src/click/__init__.py", "")
        for diagnostic in (False, True):
            def pytest(args, *, cwd, env, timeout, **kwargs):
                self.assertEqual(args[-1], "tests")
                self.assertEqual("-W" in args, diagnostic)
                self.assertNotIn("OPENAI_API_KEY", env)
                self.assertEqual(env["PYTEST_DISABLE_PLUGIN_AUTOLOAD"], "1")
                self.assertEqual(env["HOME"], str(cwd))
                self.assertTrue((cwd / "sitecustomize.py").is_file())
                self.assertLessEqual(timeout, 60)
                summary = dict(passed=1, failed=0, errors=0, skipped=0, xfailed=0, xpassed=0,
                               failure_reasons={})
                (cwd / "summary.json").write_text(json.dumps(summary))
                return SimpleNamespace(returncode=0)

            with patch.object(upstream.subprocess, "check_output",
                              side_effect=[b"setup.cfg\ndocs/conf.py\n", archive.getvalue()]) as git, \
                    patch.object(upstream.subprocess, "run", pytest):
                result = upstream.run(Path("."), "click", revision, diagnostic=diagnostic)
                self.assertEqual(git.call_args.args[0][-6:],
                                 [revision, "--", "src/click", "tests", "setup.cfg", "docs/conf.py"])
            self.assertEqual(result["diagnostic"], diagnostic)
            self.assertEqual(bool(result["caveats"]), diagnostic)
