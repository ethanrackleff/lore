"""Replay screened compatibility scripts against one historical source tree."""

import ast
import os
from pathlib import Path
import socket
import sys
from types import ModuleType


if __name__ != "__main__":
    import compileall
    from concurrent.futures import ThreadPoolExecutor
    import re
    import subprocess
    from tempfile import TemporaryDirectory

    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "review"))
    try:
        from grade import admissible as basic_screen
        from suites import _snapshot
    finally:
        sys.path.pop(0)


EXIT = {"pass": 10, "assertion": 11, "exception": 12, "restricted": 13, "invalid": 14}
OUTCOMES = {number: status for status, number in EXIT.items()}
TIMEOUT = 6
PACKAGES = {"click": "click", "jinja": "jinja2", "attrs": "attr", "more": "more_itertools"}
EXTERNAL = {"Editor", "edit", "edit_file", "launch", "open_url", "pager", "echo_via_pager",
            "PackageLoader", "open_file", "get_source", "find_spec", "readlink", "glob", "executable",
            "list_templates"}


def admissible(code, project=None):
    extra = {"attrs": ("attr", "attrs", "typing_extensions", "weakref", "__future__"),
             "more": ("more_itertools", "fractions"),
             "packaging": ("packaging",), "markdown": ("markdown", "html", "xml")}
    status = basic_screen(code, extra_libraries=extra.get(project, ()))
    if status != "ready":
        return status
    nodes = list(ast.walk(ast.parse(code)))
    itertools_names = {n.asname or n.name for n in nodes if isinstance(n, ast.alias)
                       and n.name == "itertools"} | {"itertools"}
    for node in nodes:
        if project == "more":
            if isinstance(node, ast.While) or isinstance(node, ast.alias) and node.name in {"count", "cycle"}:
                return "restricted"
            if isinstance(node, ast.Call) and isinstance(node.func, (ast.Name, ast.Attribute)):
                name = node.func.id if isinstance(node.func, ast.Name) else node.func.attr
                owner = getattr(node.func, "value", None)
                if (name in {"count", "cycle"} and (isinstance(node.func, ast.Name) or
                        isinstance(owner, ast.Name) and owner.id in itertools_names) or
                        name == "repeat" and len(node.args) < 2 and not node.keywords):
                    return "restricted"
        if isinstance(node, (ast.Name, ast.Attribute, ast.alias)):
            name = getattr(node, "id", None) or getattr(node, "attr", None) or node.name
            if name in EXTERNAL:
                return "restricted"
    return status


def _child(package, code=None):
    blocked = False
    ran = False
    mutations = {
        "os.chdir", "os.chmod", "os.chown", "os.exec", "os.fork", "os.forkpty",
        "os.kill", "os.killpg", "os.link", "os.mkdir", "os.posix_spawn", "os.remove",
        "os.removexattr", "os.rename", "os.rmdir", "os.setxattr", "os.symlink",
        "os.system", "os.truncate", "os.utime", "subprocess.Popen",
    }
    write_flags = os.O_WRONLY | os.O_RDWR | os.O_APPEND | os.O_CREAT | os.O_TRUNC

    def audit(event, args):
        nonlocal blocked
        if event == "socket.__new__" and args[1] == socket.AF_UNIX:
            return
        if (event in mutations or event.startswith(("ctypes.", "socket."))
                or event == "open" and args[2] & write_flags):
            blocked = True
            raise PermissionError(event)

    def record(value):
        nonlocal ran
        ran = True
        return value

    sys.addaudithook(audit)
    target = __import__(package)
    source_root = Path.cwd() if (Path.cwd() / package / "__init__.py").is_file() else Path.cwd() / "src"
    if Path(target.__file__).resolve() != source_root / package / "__init__.py":
        raise RuntimeError("Package loaded outside the extracted tree")
    tree = ast.parse(sys.stdin.read() if code is None else code)
    for node in ast.walk(tree):
        if isinstance(node, ast.Assert):
            node.test = ast.Call(ast.Name("__record_assertion__", ast.Load()), [node.test], [])
    try:
        script = compile(ast.fix_missing_locations(tree), "<probe>", "exec")
    except (SyntaxError, ValueError):
        return "invalid"
    main = ModuleType("__main__")
    main.__record_assertion__ = record
    sys.modules["__main__"] = main
    try:
        exec(script, vars(main))
    except AssertionError:
        result = "assertion"
    except BaseException:
        result = "exception"
    else:
        result = "pass" if ran else "invalid"
    return "restricted" if blocked else result


def run(repo: Path, project: str, revision: str, tests: dict[str, str],
        workers: int = 2, *, legacy_click=False, transform=None, python39=None) -> dict[str, str]:
    if project not in PACKAGES or not re.fullmatch(r"[0-9a-f]{40}", revision):
        raise ValueError("Expected a supported project and a full commit hash")
    if workers < 1:
        raise ValueError("Expected a positive worker count")
    package = PACKAGES[project]
    statuses = {key: admissible(code, project) for key, code in tests.items()}
    ready = [key for key, status in statuses.items() if status == "ready"]
    if not ready:
        return statuses
    with TemporaryDirectory() as folder:
        root = Path(folder).resolve()
        paths = {"more": ["more_itertools"], "attrs": ["src"]}.get(project, ["src/" + package])
        if legacy_click and project == "click":
            (root / "src").mkdir()
            _snapshot(repo, revision, root / "src", ["click"])
        else:
            _snapshot(repo, revision, root, paths)
        if transform is not None:
            transform(root)
        source_root = root if project == "more" else root / "src"
        source = source_root / package
        if not (source / "__init__.py").is_file() or not compileall.compile_dir(source, quiet=2):
            raise RuntimeError("Missing or invalid historical source")
        env = {
            "PATH": "/usr/bin:/bin", "PYTHONPATH": str(source_root),
            "LANG": "en_US.UTF-8", "TZ": "UTC", "PYTHONHASHSEED": "0",
            "HOME": str(root), "TMPDIR": str(root),
        }
        interpreter = [str(python39)] if python39 else [sys.executable, "-P"]
        command = [*interpreter, "-B", "-s", str(Path(__file__).resolve()), package]

        def probe(key):
            try:
                process = subprocess.run(
                    command, cwd=root, env=env, input=tests[key].encode(),
                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=TIMEOUT,
                )
            except subprocess.TimeoutExpired:
                return "timeout"
            return OUTCOMES.get(process.returncode, "error")

        with ThreadPoolExecutor(max_workers=workers) as pool:
            statuses.update(zip(ready, pool.map(probe, ready), strict=True))
    return statuses


if __name__ == "__main__":
    os._exit(EXIT[_child(sys.argv[1])])
