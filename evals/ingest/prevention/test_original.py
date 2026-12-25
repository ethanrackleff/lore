import io
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from zipfile import ZipFile

import original


REVISION = "a" * 40


def snapshot(files):
    data = io.BytesIO()
    with ZipFile(data, "w") as archive:
        for name, content in files.items():
            archive.writestr(name, content)
    return data.getvalue()


class OriginalTest(unittest.TestCase):
    def test_rejects_unknown_projects_and_unpinned_revisions(self):
        for project, revision in (("other", REVISION), ("attrs", "HEAD"), ("more", "A" * 40)):
            with self.assertRaises(ValueError):
                original.run(Path("."), project, revision)

    def test_discovery_includes_load_tests_and_isolates_environment(self):
        tests = """
import os
from pathlib import Path
import socket
import unittest

def load_tests(loader, tests, pattern):
    tests.addTest(unittest.FunctionTestCase(lambda: None))
    return tests

class Fixture(unittest.TestCase):
    def test_isolated(self):
        self.assertEqual(Path.cwd(), Path.home())
        self.assertNotIn("PARENT_SECRET", os.environ)
        with self.assertRaisesRegex(PermissionError, "socket"):
            socket.socket()

    @unittest.skip("fixture")
    def test_skip(self):
        pass

    @unittest.expectedFailure
    def test_expected(self):
        self.fail()

    def test_failure(self):
        self.fail("fixture")

    def test_error(self):
        raise ValueError("fixture")
"""
        archive = snapshot({"more_itertools/__init__.py": "", "tests/__init__.py": "",
                            "tests/test_fixture.py": tests})
        with patch.dict(os.environ, PARENT_SECRET="private"), patch.object(
            original.subprocess, "check_output", return_value=archive,
        ) as git:
            result = original.run(Path("."), "more", REVISION)
        self.assertEqual(git.call_args.args[0][-4:], [REVISION, "--", "more_itertools", "tests"])
        self.assertEqual(git.call_args.kwargs["env"]["GIT_ALLOW_PROTOCOL"], "")
        self.assertNotIn("PARENT_SECRET", git.call_args.kwargs["env"])
        self.assertEqual((result["passed"], result["skipped"], result["xfailed"]), (2, 1, 1))
        self.assertEqual((result["failed"], result["errors"], result["returncode"]), (1, 1, 1))
        self.assertEqual(result["failure_ids"], ["tests.test_fixture.Fixture.test_failure"])
        self.assertEqual(result["error_ids"], ["tests.test_fixture.Fixture.test_error"])
        self.assertEqual(result["failure_reasons"], {"AssertionError: fixture": 1, "ValueError: fixture": 1})

    def test_missing_attrs_package_cannot_fall_back_to_installed_dependency(self):
        archive = snapshot({"src/attr/__init__.py": ""})
        with patch.object(original.subprocess, "check_output", side_effect=[b"tox.ini\n", archive]) as git:
            with self.assertRaisesRegex(ValueError, "Missing source package"):
                original.run(Path("."), "attrs", REVISION)
        self.assertEqual(git.call_args.args[0][-6:],
                         [REVISION, "--", "src/attr", "src/attrs", "tests", "tox.ini"])

    def test_attrs_metadata_uses_one_stable_release_tag(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            source = root / "src"
            source.mkdir()
            for tags in ([], ["1.0.0rc1"], ["1.0.0", "1.0.1"]):
                with self.assertRaisesRegex(ValueError, "one stable"):
                    original._attrs_metadata(root, tags)
            original._attrs_metadata(root, ["v1.0.0", "unrelated"])
            with patch.object(sys, "path", [str(source), *sys.path]):
                dist = original.distribution("attrs")
                self.assertEqual(dist.version, "1.0.0")
                self.assertEqual(dist.locate_file(""), source)

    def test_rejects_empty_suite_and_incorrect_import_origin(self):
        for module, message in (("", "Incomplete"), ("__file__ = '/foreign.py'", "outside the snapshot")):
            archive = snapshot({"more_itertools/__init__.py": module, "tests/__init__.py": ""})
            with patch.object(original.subprocess, "check_output", return_value=archive):
                with self.assertRaisesRegex(RuntimeError, message):
                    original.run(Path("."), "more", REVISION)
