"""Run the original runtime tests from a trusted local Git snapshot offline."""

import argparse
import ast
from collections import Counter
import io
import json
from pathlib import Path
import platform
import re
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from zipfile import ZipFile


PROJECTS = ("packaging", "markdown")


def _extensions(root):
    group = "markdown.extensions"
    setup = root / "setup.py"
    if setup.is_file():
        for node in ast.walk(ast.parse(setup.read_text(encoding="utf-8"))):
            if isinstance(node, ast.Dict):
                for key, value in zip(node.keys, node.values):
                    if isinstance(key, ast.Constant) and key.value == group:
                        return ast.literal_eval(value)
    if (root / "pyproject.toml").is_file():
        import tomllib

        config = tomllib.loads((root / "pyproject.toml").read_text(encoding="utf-8"))
        entries = config.get("project", {}).get("entry-points", {}).get(group, {})
        if entries:
            return [f"{name} = {value}" for name, value in entries.items()]
    raise ValueError("No Markdown extension entry points found in snapshot")


def _markdown():
    class Result(unittest.TextTestResult):
        passed = 0

        def addSuccess(self, test):
            self.passed += 1
            super().addSuccess(test)

    loader = unittest.TestLoader()
    suite = loader.discover("tests")
    if loader.errors:
        raise RuntimeError("\n".join(loader.errors))
    result = unittest.TextTestRunner(resultclass=Result).run(suite)
    reasons = Counter(detail.strip().splitlines()[-1] for _, detail in result.failures + result.errors)
    report = dict(
        python=platform.python_version(), passed=result.passed, skipped=len(result.skipped),
        xfailed=len(result.expectedFailures), xpassed=len(result.unexpectedSuccesses),
        failed=len(result.failures), errors=len(result.errors), deselected=0,
        failure_ids=[test.id() for test, _ in result.failures],
        error_ids=[test.id() for test, _ in result.errors], failure_reasons=dict(reasons),
        skip_reasons=dict(Counter(reason for _, reason in result.skipped)),
    )
    Path("summary.json").write_text(json.dumps(report), encoding="utf-8")
    return int(not result.wasSuccessful())


def _child(project):
    mac_version = [sys.executable, "-sS", "-c", "import platform; print(platform.mac_ver()[0])"]

    def offline(event, args):
        if event == "subprocess.Popen" and args == (
            sys.executable, mac_version, None, {"SYSTEM_VERSION_COMPAT": "0"},
        ):
            return
        if event.startswith("socket.") or event in {
            "subprocess.Popen", "os.system", "os.exec", "os.posix_spawn",
        }:
            raise PermissionError(f"Disabled during upstream tests: {event}")

    sys.addaudithook(offline)
    root = Path.cwd()
    source = root / "src" if (root / "src" / project / "__init__.py").is_file() else root
    sys.path.insert(0, str(source))
    if project == "markdown":
        entries = _extensions(root)
        info = source / "Markdown.dist-info"
        info.mkdir()
        (info / "METADATA").write_text("Metadata-Version: 2.1\nName: Markdown\n")
        (info / "entry_points.txt").write_text("\n".join(["[markdown.extensions]", *entries, ""]))
    module = __import__(project)
    if Path(module.__file__).resolve() != source / project / "__init__.py":
        raise RuntimeError(f"Loaded {project} outside the snapshot")
    if project == "markdown":
        return _markdown()

    import pytest

    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "chronology"))
    import upstream as reporter

    return pytest.main([
        "-p", "no:cacheprovider", "--strict-markers", "-q", "--tb=short", "--confcutdir=.", "tests",
    ], plugins=[reporter])


def run(repo: Path, project: str, revision: str) -> dict:
    if project not in PROJECTS or not re.fullmatch(r"[0-9a-f]{40}", revision):
        raise ValueError("Expected a supported project and full lowercase revision")
    with TemporaryDirectory() as folder:
        root = Path(folder).resolve()
        env = {
            "PATH": "/usr/bin:/bin", "HOME": str(root), "TMPDIR": str(root),
            "LANG": "en_US.UTF-8", "TZ": "UTC", "PYTHONHASHSEED": "0",
            "PYTHONNOUSERSITE": "1", "PYTEST_DISABLE_PLUGIN_AUTOLOAD": "1",
            "GIT_ALLOW_PROTOCOL": "", "GIT_NO_LAZY_FETCH": "1", "GIT_NO_REPLACE_OBJECTS": "1",
        }
        archive = subprocess.check_output(
            ["git", "-C", str(repo), "archive", "--format=zip", revision],
            env=env, timeout=30, stderr=subprocess.PIPE,
        )
        with ZipFile(io.BytesIO(archive)) as snapshot:
            snapshot.extractall(root)
        if not (root / "tests").is_dir() or not any(
            (directory / project / "__init__.py").is_file() for directory in (root, root / "src")
        ):
            raise ValueError("Snapshot missing source package or tests")
        process = subprocess.run(
            [sys.executable, "-B", "-s", "-P", str(Path(__file__).resolve()), "--child", project],
            cwd=root, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT, timeout=180,
        )
        summary = root / "summary.json"
        if process.returncode not in (0, 1) or not summary.is_file():
            detail = process.stdout.decode(errors="replace")[-2500:]
            raise RuntimeError(f"Upstream tests did not complete (exit {process.returncode}): {detail}")
        report = json.loads(summary.read_text(encoding="utf-8"))
        report.pop("markupsafe", None)
        failures = report["failed"] + report["errors"]
        if project == "markdown":
            failures += report["xpassed"]
        completed = sum(report[key] for key in ("passed", "skipped", "xfailed", "xpassed"))
        if bool(failures) != bool(process.returncode) or not (failures or completed):
            raise RuntimeError("Incomplete or contradictory upstream test report")
        return dict(report, project=project, revision=revision, returncode=process.returncode)


if __name__ == "__main__":
    if sys.argv[1:2] == ["--child"]:
        sys.exit(_child(sys.argv[2]))
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("project", choices=PROJECTS)
    parser.add_argument("repo", type=Path)
    parser.add_argument("revision")
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    result = run(args.repo, args.project, args.revision)
    args.output.write_text(json.dumps(result, indent=2, sort_keys=True) + "\n", encoding="utf-8")
