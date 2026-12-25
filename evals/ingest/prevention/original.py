"""Run each pinned release's original Python runtime tests offline."""

from collections import Counter
from importlib.metadata import distribution
import io
import json
from pathlib import Path
import platform
import re
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from zipfile import ZipFile


PACKAGES = {"attrs": ("src/attr", "src/attrs"), "more": ("more_itertools",)}
CONFIG = ("conftest.py", "pytest.ini", ".pytest.ini", "tox.ini", "pyproject.toml", "setup.cfg")


def _attrs_metadata(root, tags):
    versions = {tag.lstrip("v") for tag in tags if re.fullmatch(r"v?\d+\.\d+\.\d+", tag)}
    if len(versions) != 1:
        raise ValueError("Expected one stable attrs release version at the revision")
    version = versions.pop()
    info = root / "src" / f"attrs-{version}.dist-info"
    info.mkdir()
    headers = ["Metadata-Version: 2.1", "Name: attrs", f"Version: {version}"]
    if (root / "pyproject.toml").is_file():
        try:
            import tomllib
        except ImportError:
            import tomli as tomllib
        project = tomllib.loads((root / "pyproject.toml").read_text()).get("project", {})
        if project.get("description"):
            headers.append("Summary: " + project["description"])
        for person in project.get("authors", []):
            if "email" in person and "name" in person:
                headers.append(f'Author-email: {person["name"]} <{person["email"]}>')
        for title, url in project.get("urls", {}).items():
            headers.append(f"Project-URL: {title}, {url}")
    (info / "METADATA").write_text("\n".join(headers) + "\n")


def _unittest():
    class Result(unittest.TextTestResult):
        passed = 0

        def addSuccess(self, test):
            self.passed += 1
            super().addSuccess(test)

    suite = unittest.defaultTestLoader.discover(".")
    result = unittest.TextTestRunner(resultclass=Result).run(suite)
    reasons = Counter(detail.strip().splitlines()[-1] for _, detail in result.failures + result.errors)
    report = dict(
        python=platform.python_version(), passed=result.passed, skipped=len(result.skipped),
        xfailed=len(result.expectedFailures), xpassed=len(result.unexpectedSuccesses),
        failed=len(result.failures), errors=len(result.errors), deselected=0,
        failure_ids=[test.id() for test, _ in result.failures],
        error_ids=[test.id() for test, _ in result.errors], failure_reasons=dict(reasons),
    )
    Path("summary.json").write_text(json.dumps(report), encoding="utf-8")
    return int(not result.wasSuccessful())


def _child(project):
    def offline(event, args):
        if event.startswith("socket.") or event in {
            "subprocess.Popen", "os.system", "os.exec", "os.posix_spawn",
        }:
            raise PermissionError(f"Disabled during original tests: {event}")

    sys.addaudithook(offline)
    for package in PACKAGES[project]:
        module = __import__(Path(package).name)
        if Path(module.__file__).resolve() != Path.cwd() / package / "__init__.py":
            raise RuntimeError(f"Loaded {package} outside the snapshot")
    if project == "more":
        return _unittest()
    if distribution("attrs").locate_file("").resolve() != Path.cwd() / "src":
        raise RuntimeError("Loaded attrs metadata outside the snapshot")

    import cutoff_report
    import pytest

    return pytest.main([
        "-p", "no:cacheprovider", "-p", "_hypothesis_pytestplugin", "--hypothesis-seed=0",
        "-q", "--tb=short", "--confcutdir=.", "tests",
    ], plugins=[cutoff_report])


def run(repo: Path, project: str, revision: str, *, transform=None) -> dict:
    if project not in PACKAGES or not re.fullmatch(r"[0-9a-f]{40}", revision):
        raise ValueError("Expected a supported project and full lowercase revision")
    with TemporaryDirectory() as folder:
        root = Path(folder).resolve()
        env = {
            "PATH": "/usr/bin:/bin", "HOME": str(root), "TMPDIR": str(root),
            "LANG": "en_US.UTF-8", "TZ": "UTC", "PYTHONHASHSEED": "0",
            "PYTHONNOUSERSITE": "1", "PYTEST_DISABLE_PLUGIN_AUTOLOAD": "1",
            "GIT_ALLOW_PROTOCOL": "", "GIT_NO_LAZY_FETCH": "1", "GIT_NO_REPLACE_OBJECTS": "1",
        }

        def git(*args):
            return subprocess.check_output(
                ["git", "-C", str(repo), *args], env=env, timeout=30, stderr=subprocess.PIPE,
            )

        paths = [*PACKAGES[project], "tests"]
        if project == "attrs":
            paths.extend(git("ls-tree", "--name-only", revision, "--", *CONFIG).decode().splitlines())
        archive = git("archive", "--format=zip", revision, "--", *paths)
        with ZipFile(io.BytesIO(archive)) as snapshot:
            snapshot.extractall(root)
        if transform is not None:
            transform(root)
        if any(not (root / pkg / "__init__.py").is_file() for pkg in PACKAGES[project]):
            raise ValueError("Missing source package in snapshot")
        if project == "attrs":
            _attrs_metadata(root, git("tag", "--points-at", revision).decode().splitlines())
            env["PYTHONPATH"] = str(root / "src")
            reporter = Path(__file__).resolve().parents[1] / "chronology" / "upstream.py"
            shutil.copyfile(reporter, root / "cutoff_report.py")
        shutil.copyfile(__file__, root / "original.py")
        process = subprocess.run(
            [sys.executable, "-B", "-s", "original.py", project], cwd=root, env=env,
            stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=180,
        )
        summary = root / "summary.json"
        if process.returncode not in (0, 1) or not summary.is_file():
            detail = process.stdout.decode(errors="replace")[-2000:]
            raise RuntimeError(f"Original tests did not complete (exit {process.returncode}): {detail}")
        report = json.loads(summary.read_text(encoding="utf-8"))
        report.pop("markupsafe", None)
        failures = report["failed"] + report["errors"]
        if project == "more":
            failures += report["xpassed"]
        completed = sum(report[key] for key in ("passed", "skipped", "xfailed", "xpassed"))
        if bool(failures) != bool(process.returncode) or not (failures or completed):
            raise RuntimeError("Incomplete or contradictory original test report")
        caveats = ["Runtime pytest suite only. Static type checks excluded."] if project == "attrs" else []
        return dict(report, project=project, revision=revision, returncode=process.returncode,
                    caveats=caveats)


if __name__ == "__main__":
    sys.exit(_child(sys.argv[1]))
