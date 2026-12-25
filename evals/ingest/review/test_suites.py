from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import suites


class SuiteTest(unittest.TestCase):
    def test_results_and_infrastructure_errors(self):
        with TemporaryDirectory() as folder:
            report = Path(folder) / "out.xml"
            with self.assertRaises(RuntimeError):
                suites._statuses(report, 0)
            expected = ("pass", "failure", "skipped", "error")
            rows = [f'<testcase classname="suite" name="{name}"><{name}/></testcase>'
                    for name in expected]
            report.write_text("<testsuite>" + "".join(rows) + "</testsuite>")
            self.assertEqual(suites._statuses(report, 1), {"suite::" + k: k for k in expected})
            for code in (0, 2, 3, 4, 5):
                with self.assertRaises(RuntimeError):
                    suites._statuses(report, code)
            for data in ("", rows[0] * 2):
                report.write_text("<testsuite>" + data + "</testsuite>")
                with self.assertRaises(RuntimeError):
                    suites._statuses(report, 0)

    def test_archives_fixed_tests_and_isolates_replacement(self):
        case = dict(repo="jinja", base="a" * 40, fix="b" * 40,
                    file="src/jinja2/utils.py", tests=["tests/test_utils.py"])

        def snapshot(repo, revision, root, paths):
            if paths == ["tests"]:
                self.assertEqual(revision, case["fix"])
            else:
                self.assertEqual(paths, ["src/jinja2"])
                target = root / case["file"]
                target.parent.mkdir(parents=True)
                target.write_text(revision)

        for base, replacement in ((True, None), (False, None), (False, "edited")):
            def run(args, *, cwd, env, **kwargs):
                self.assertEqual(env["PYTHONHASHSEED"], "0")
                self.assertEqual(env["PYTEST_DISABLE_PLUGIN_AUTOLOAD"], "1")
                self.assertNotIn("OPENAI_API_KEY", env)
                self.assertEqual((cwd / case["file"]).read_text(),
                                 replacement or case["base" if base else "fix"])
                report = Path(args[args.index("--junitxml") + 1])
                report.write_text('<testsuite><testcase classname="s" name="t"/></testsuite>')
                return suites.subprocess.CompletedProcess(args, 0)

            with patch.object(suites, "_snapshot", snapshot), patch.object(suites.subprocess, "run", run):
                self.assertEqual(suites.suite("repo", case, replacement, base=base), {"s::t": "pass"})
        with self.assertRaises(ValueError):
            suites.suite("repo", case, "edited", base=True)
        with self.assertRaises(ValueError):
            suites.suite("repo", dict(case, file="src/jinja2/../../other.py"))
