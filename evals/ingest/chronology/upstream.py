"""Run each release's default upstream suite on its own source."""

from collections import Counter
import io
import json
import os
from pathlib import Path
import platform
import re
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile


EVENT_LOOP = "There is no current event loop"
CONFIG = ("setup.cfg", "pyproject.toml", "pytest.ini", ".pytest.ini", "tox.ini", "docs/conf.py")
OFFLINE = """import sys
def offline(event, args):
    if event in {"socket.connect", "socket.getaddrinfo", "socket.gethostbyname",
                 "socket.gethostbyaddr", "socket.sendto", "socket.sendmsg"}:
        raise RuntimeError("Network disabled during cutoff tests")
sys.addaudithook(offline)
"""


def pytest_terminal_summary(terminalreporter):
    from importlib.metadata import version

    stats = terminalreporter.stats
    failures = stats.get("failed", [])
    errors = stats.get("error", [])
    reasons = Counter()
    for report in [*failures, *errors]:
        crash = getattr(report.longrepr, "reprcrash", None)
        message = crash.message if crash else str(report.longrepr)
        reasons[message.splitlines()[0] if message else "Unknown"] += 1
    result = {
        "python": platform.python_version(),
        "pytest": version("pytest"),
        "markupsafe": version("markupsafe") if Path("src/jinja2").is_dir() else None,
        **{key: len(stats.get(key, [])) for key in ("passed", "skipped", "xfailed", "xpassed", "deselected")},
        "failed": len(failures),
        "errors": len(errors),
        "failure_ids": [item.nodeid for item in failures],
        "error_ids": [item.nodeid for item in errors],
        "failure_reasons": dict(reasons),
    }
    Path("summary.json").write_text(json.dumps(result), encoding="utf-8")


def run(repo: Path, project: str, revision: str, *, diagnostic=False) -> dict:
    if project not in {"click", "jinja"} or not re.fullmatch(r"[0-9a-f]{40}", revision):
        raise ValueError("Expected a supported project and full revision")
    package = {"click": "click", "jinja": "jinja2"}[project]
    with TemporaryDirectory() as folder:
        root = Path(folder).resolve()
        env = {
            "PATH": os.pathsep.join((str(Path(sys.executable).parent), "/usr/bin", "/bin")),
            "HOME": str(root), "TMPDIR": str(root), "LANG": "en_US.UTF-8",
            "PYTHONPATH": os.pathsep.join((str(root / "src"), str(root))),
            "PYTHONHASHSEED": "0", "PYTHONNOUSERSITE": "1",
            "PYTEST_DISABLE_PLUGIN_AUTOLOAD": "1", "GIT_ALLOW_PROTOCOL": "",
            "GIT_NO_LAZY_FETCH": "1", "GIT_NO_REPLACE_OBJECTS": "1",
        }
        def git(*args):
            return subprocess.check_output(
                ["git", "-C", str(repo), *args], env=env, timeout=30, stderr=subprocess.PIPE,
            )

        config = git("ls-tree", "-r", "--name-only", revision, "--", *CONFIG).decode().splitlines()
        paths = [f"src/{package}", "tests", *config]
        data = git("archive", "--format=zip", revision, "--", *paths)
        with ZipFile(io.BytesIO(data)) as snapshot:
            snapshot.extractall(root)
        metadata_test = root / "tests/test_deprecations.py"
        if project == "click" and metadata_test.exists() and "importlib.metadata.version" in metadata_test.read_text():
            import tomllib

            package_data = tomllib.loads((root / "pyproject.toml").read_text())["project"]
            version = package_data["version"]
            if package_data["name"] != "click" or not re.fullmatch(r"\d+\.\d+\.\d+", version):
                raise ValueError("Expected a stable project version")
            info = root / "src" / f"click-{version}.dist-info"
            info.mkdir()
            (info / "METADATA").write_text(f"Metadata-Version: 2.1\nName: click\nVersion: {version}\n")
        if not (root / "src" / package / "__init__.py").is_file():
            raise ValueError("Missing cutoff package")
        (root / "sitecustomize.py").write_text(OFFLINE, encoding="utf-8")
        shutil.copyfile(__file__, root / "cutoff_report.py")
        args = [sys.executable, "-B", "-m", "pytest", "-p", "no:cacheprovider",
                "-p", "pytest_timeout", "-p", "cutoff_report", "-q", "--tb=short",
                "--confcutdir=."]
        if diagnostic:
            args.extend(["-W", f"default:{EVENT_LOOP}:DeprecationWarning"])
        proc = subprocess.run(
            [*args, "tests"], cwd=root, env=env, stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=60,
        )
        summary = root / "summary.json"
        if proc.returncode not in (0, 1) or not summary.is_file():
            detail = proc.stdout.decode(errors="replace")[-2000:]
            raise RuntimeError(f"pytest did not complete (exit {proc.returncode}): {detail}")
        result = json.loads(summary.read_text(encoding="utf-8"))
        failed = result["failed"] + result["errors"]
        completed = sum(result[key] for key in ("passed", "skipped", "xfailed", "xpassed"))
        if bool(failed) != bool(proc.returncode) or not (failed or completed):
            raise RuntimeError("Incomplete or contradictory pytest report")
        caveats = []
        if f"DeprecationWarning: {EVENT_LOOP}" in result["failure_reasons"]:
            caveats.append("The suite treats Python's event-loop deprecation warning as an error.")
        if "AssertionError: Traceback did not match:" in result["failure_reasons"]:
            caveats.append("A traceback format assertion failed. Formatting varies by Python version.")
        if diagnostic:
            caveats.append(f"Diagnostic only. DeprecationWarning '{EVENT_LOOP}' set to default.")
        return dict(result, project=project, revision=revision, diagnostic=diagnostic,
                    returncode=proc.returncode, caveats=caveats)
