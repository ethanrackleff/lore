"""Run each reviewed check in a separate process against one ephemeral snapshot."""

import ast
import io
import json
import os
from pathlib import Path
import re
import signal
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from prepare import CUT, HERE, git
from upstream import _extensions

sys.path.insert(0, str(HERE.parent / "chronology"))
try:
    from execute import EXIT, OUTCOMES, _child, admissible
finally:
    sys.path.pop(0)


def screen(code, project):
    status = admissible(code, project)
    if status != "ready":
        return status
    library = {project, "re", "itertools", "collections", "textwrap", "warnings",
               "html", "xml", "functools", "operator", "string", "typing", "decimal"}
    for node in ast.walk(ast.parse(code)):
        if isinstance(node, (ast.While, ast.AsyncFor)):
            return "restricted"
        if isinstance(node, ast.Import) and any(n.name.split(".")[0] not in library for n in node.names):
            return "restricted"
        if isinstance(node, ast.ImportFrom) and (node.module or "").split(".")[0] not in library:
            return "restricted"
    return status


def batch(project):
    tests = json.load(sys.stdin)
    source = Path.cwd() / "src" if (Path.cwd() / "src" / project).is_dir() else Path.cwd()
    sys.path.insert(0, str(source))
    states = {}
    for key, code in tests.items():
        pid = os.fork()
        if pid == 0:
            try:
                signal.alarm(5)
                with open(os.devnull, "w") as sink:
                    os.dup2(sink.fileno(), 1)
                os._exit(EXIT[_child(project, code)])
            except BaseException:
                os._exit(20)
        status = os.waitstatus_to_exitcode(os.waitpid(pid, 0)[1])
        states[key] = OUTCOMES.get(status, "timeout" if status == -signal.SIGALRM else "error")
    print(json.dumps(states))


def run(repo, project, sha, tests):
    if project not in CUT or not re.fullmatch(r"[0-9a-f]{40}", sha):
        raise ValueError("Expected a supported project at a pinned revision")
    if not tests or any(screen(code, project) != "ready" for code in tests.values()):
        raise ValueError("Use only screened checks")
    with TemporaryDirectory() as folder:
        root = Path(folder).resolve()
        paths = [project, "src/" + project]
        if project == "markdown":
            paths.extend(["setup.py", "pyproject.toml"])
        files = git(repo, "ls-tree", "--name-only", "-r", sha, "--", *paths).splitlines()
        keep = [name for name in paths if any(f == name or f.startswith(name + "/") for f in files)]
        if not keep:
            raise ValueError("No runtime source in snapshot")
        data = subprocess.check_output(["git", "-C", str(repo), "archive", "--format=zip", sha, "--", *keep])
        with ZipFile(io.BytesIO(data)) as archive:
            archive.extractall(root)
        if project == "markdown":
            entries = _extensions(root)
            info = root / "Markdown.dist-info"
            info.mkdir()
            (info / "METADATA").write_text("Metadata-Version: 2.1\nName: Markdown\n")
            (info / "entry_points.txt").write_text("\n".join(["[markdown.extensions]", *entries, ""]))
        env = {"PATH": "/usr/bin:/bin", "HOME": str(root), "TMPDIR": str(root),
               "LANG": "en_US.UTF-8", "TZ": "UTC", "PYTHONHASHSEED": "0"}
        result = subprocess.run([sys.executable, "-B", "-S", str(Path(__file__).resolve()), project],
                                input=json.dumps(tests), text=True, cwd=root, env=env, capture_output=True,
                                timeout=150, check=True)
        states = json.loads(result.stdout)
        if states.keys() != tests.keys() or set(states.values()) - {"pass", "exception", "assertion", "invalid", "restricted"}:
            raise RuntimeError(f"Inspect interpreter or timeout on {sha}: {states}")
        return states


if __name__ == "__main__":
    batch(sys.argv[1])
