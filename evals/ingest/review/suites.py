"""Run selected maintainer tests against an isolated historical checkout."""

import io
import os
from pathlib import Path
import re
import subprocess
import sys
import tarfile
from tempfile import TemporaryDirectory
import xml.etree.ElementTree as ET


def _git(repo, *args):
    return subprocess.check_output(["git", "-C", str(repo), *args])


def _snapshot(repo, rev, root, paths):
    data = _git(repo, "archive", rev, "--", *paths)
    with tarfile.open(fileobj=io.BytesIO(data)) as archive:
        archive.extractall(root, filter="data")


def _statuses(report, code):
    if code not in (0, 1) or not report.is_file():
        raise RuntimeError(f"pytest did not complete (exit {code})")
    statuses = {}
    for test in ET.parse(report).findall(".//testcase"):
        name = test.attrib["classname"] + "::" + test.attrib["name"]
        if name in statuses:
            raise RuntimeError(f"Duplicate pytest result for {name}")
        statuses[name] = next(
            (tag for tag in ("error", "failure", "skipped") if test.find(tag) is not None),
            "pass",
        )
    failed = any(value in ("failure", "error") for value in statuses.values())
    if not statuses or failed != (code == 1):
        raise RuntimeError("Incomplete or contradictory pytest report")
    return statuses


def suite(repo, case, source=None, *, base=False):
    """Use fixed-revision tests for the pristine base, reference, or reviewed replacement."""
    if base and source is not None:
        raise ValueError("Cannot override the pristine base")
    package = {"click": "src/click", "jinja": "src/jinja2"}[case["repo"]]
    rev = case["base"] if base else case["fix"]
    if not all(re.fullmatch(r"[0-9a-f]{40}", sha) for sha in (rev, case["fix"])):
        raise ValueError("Expected full commit hashes")
    if not case["tests"] or not all(
        re.fullmatch(r"tests/test_\w+\.py", name) for name in case["tests"]
    ):
        raise ValueError("Expected test modules")
    if not re.fullmatch(package + r"/\w+\.py", case["file"]):
        raise ValueError("Invalid source path")
    with TemporaryDirectory() as folder:
        root = Path(folder).resolve()
        paths = [package]
        if case["repo"] == "click":
            paths.extend(_git(repo, "ls-tree", "--name-only", rev, "--", "pyproject.toml",
                              "setup.cfg", "docs/conf.py").decode().splitlines())
        _snapshot(repo, rev, root, paths)
        _snapshot(repo, case["fix"], root, ["tests"])
        target = root / case["file"]
        if not target.is_file() or target.resolve() != target:
            raise ValueError("Expected an existing source file")
        if source is not None:
            target.write_text(source, encoding="utf-8")
        report = root / "scores.xml"
        env = {
            "PATH": os.pathsep.join((str(Path(sys.executable).parent), "/usr/bin", "/bin")),
            "PYTHONPATH": str(root / "src"), "PYTHONHASHSEED": "0",
            "PYTEST_DISABLE_PLUGIN_AUTOLOAD": "1", "LANG": "en_US.UTF-8",
            "HOME": folder, "TMPDIR": folder,
        }
        run = subprocess.run(
            [sys.executable, "-B", "-m", "pytest", "-p", "no:cacheprovider",
             "-q", "--tb=short", "--junitxml", str(report), *case["tests"]],
            cwd=root, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT, timeout=30,
        )
        return _statuses(report, run.returncode)
