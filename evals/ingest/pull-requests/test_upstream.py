import io
import os
from pathlib import Path
import unittest
from unittest.mock import patch
from zipfile import ZipFile

import upstream


REVISION = "a" * 40


def snapshot(files):
    data = io.BytesIO()
    with ZipFile(data, "w") as archive:
        for name, content in files.items():
            archive.writestr(name, content)
    return data.getvalue()


def markdown(tests):
    return snapshot({
        "markdown/__init__.py": "extension = 'loaded'",
        "setup.py": "setup(entry_points={'markdown.extensions': ['sample = markdown:extension']})",
        "tests/test_fixture.py": tests,
        "test_outside.py": "raise RuntimeError('outside tests')",
        "docs/example.txt": "fixture",
    })


class UpstreamTest(unittest.TestCase):
    def test_rejects_unknown_projects_and_unpinned_revisions(self):
        for project, revision in (("other", REVISION), ("markdown", "HEAD"), ("packaging", "A" * 40)):
            with self.assertRaises(ValueError):
                upstream.run(Path("."), project, revision)

    def test_markdown_discovery_isolation_and_reporting(self):
        tests = """
from importlib.metadata import entry_points
import os
from pathlib import Path
import socket
import subprocess
import unittest

class Example(unittest.TestCase):
    def test_isolated(self):
        self.assertEqual(Path.cwd(), Path.home())
        self.assertNotIn("PARENT_SECRET", os.environ)
        self.assertEqual(Path("docs/example.txt").read_text(), "fixture")
        entries = entry_points(group="markdown.extensions", name="sample")
        self.assertEqual(next(iter(entries)).load(), "loaded")
        with self.assertRaisesRegex(PermissionError, "socket"):
            socket.socket()
        with self.assertRaisesRegex(PermissionError, "subprocess"):
            subprocess.run(["true"])

    @unittest.skip("fixture")
    def test_skip(self):
        pass

    @unittest.expectedFailure
    def test_expected(self):
        self.fail()

    @unittest.expectedFailure
    def test_unexpected(self):
        pass

    def test_error(self):
        raise ValueError("fixture")

    def test_failure(self):
        self.fail("fixture")
"""
        with patch.dict(os.environ, PARENT_SECRET="private"), patch.object(
            upstream.subprocess, "check_output", return_value=markdown(tests),
        ) as git:
            result = upstream.run(Path("."), "markdown", REVISION)
        self.assertEqual(git.call_args.args[0][-3:], ["archive", "--format=zip", REVISION])
        self.assertEqual(git.call_args.kwargs["env"]["GIT_ALLOW_PROTOCOL"], "")
        self.assertNotIn("PARENT_SECRET", git.call_args.kwargs["env"])
        self.assertFalse(Path(git.call_args.kwargs["env"]["HOME"]).exists())
        self.assertEqual(result["revision"], REVISION)
        for key in ("passed", "skipped", "failed", "errors", "xpassed", "xfailed", "returncode"):
            self.assertEqual(result[key], 1, key)
        self.assertEqual(result["failure_ids"], ["test_fixture.Example.test_failure"])
        self.assertEqual(result["error_ids"], ["test_fixture.Example.test_error"])
        self.assertEqual(result["skip_reasons"], {"fixture": 1})

    def test_source_is_required_and_checked_in_both_layouts(self):
        with patch.object(upstream.subprocess, "check_output", return_value=snapshot({"tests/a": ""})):
            with self.assertRaisesRegex(ValueError, "missing source"):
                upstream.run(Path("."), "packaging", REVISION)
        for directory in ("packaging", "src/packaging"):
            archive = snapshot({f"{directory}/__init__.py": "__file__ = '/foreign.py'", "tests/a": ""})
            with patch.object(upstream.subprocess, "check_output", return_value=archive):
                with self.assertRaisesRegex(RuntimeError, "outside the snapshot"):
                    upstream.run(Path("."), "packaging", REVISION)

    def test_empty_or_broken_discovery_is_not_a_completed_run(self):
        for tests, reason in (("", "Incomplete"), ("import no_such_fixture", "no_such_fixture")):
            with patch.object(upstream.subprocess, "check_output", return_value=markdown(tests)):
                with self.assertRaisesRegex(RuntimeError, reason):
                    upstream.run(Path("."), "markdown", REVISION)
