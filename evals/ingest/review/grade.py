"""Evaluate frozen compatibility checks in disposable source trees."""

import argparse
import ast
from concurrent.futures import ThreadPoolExecutor
from difflib import SequenceMatcher, unified_diff
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory

from suites import _git, _snapshot, suite


def load(directory, name):
    return json.loads((directory / (name + ".json")).read_bytes())


def save(directory, name, obj):
    with (directory / (name + ".json")).open("x") as output:
        json.dump(obj, output, sort_keys=True, indent=2)
        output.write("\n")


def reviewed(directory, name, digest):
    raw = (directory / (name + "-answers.json")).read_bytes()
    if hashlib.sha256(raw).hexdigest() != digest:
        raise ValueError("Inspect the answer file and supply its exact digest")
    rows = json.loads(raw)
    expected = {j["id"] for j in load(directory, name)}
    if len(rows) != len(expected) or {row["id"] for row in rows} != expected:
        raise ValueError("Incomplete answer set")
    return rows


def admissible(code, *, extra_libraries=()):
    if not isinstance(code, str) or not code.strip():
        return "abstain"
    if len(code) > 6000:
        return "invalid"
    if "get_source" in code and ".py" in code:
        return "restricted"
    try:
        tree = ast.parse(code)
    except (SyntaxError, ValueError):
        return "invalid"
    libraries = {"click", "jinja2", "markupsafe", "io", "math", "decimal", "asyncio",
                 "collections", "types", "functools", "itertools", "re", "enum", "typing",
                 "datetime", "inspect", "contextlib", "copy", "operator", "pickle", "sys",
                 "unittest", "textwrap", "dataclasses", "warnings", "pathlib"}
    libraries.update(extra_libraries)
    banned = {"open", "eval", "exec", "compile", "breakpoint", "__import__", "system",
              "getsource", "getfile", "getsourcefile", "Popen", "connect", "write_text",
              "write_bytes", "unlink", "listdir", "getenv", "environ", "subprocess",
              "isolated_filesystem", "modules", "exit", "chdir", "read_text", "read_bytes"}
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            if any(alias.name.split(".")[0] not in libraries for alias in node.names):
                return "restricted"
        if isinstance(node, ast.ImportFrom) and (node.module or "").split(".")[0] not in libraries:
            return "restricted"
        if isinstance(node, ast.Name) and node.id in banned:
            return "restricted"
        if isinstance(node, ast.Attribute) and node.attr in banned:
            return "restricted"
    if not any(isinstance(node, ast.Assert) for node in ast.walk(tree)):
        return "invalid"
    return "ready"


def probe(repo, case, code, revision, source=None):
    status = admissible(code)
    if status != "ready":
        return status
    with TemporaryDirectory() as directory:
        root = Path(directory).resolve()
        package = "src/click" if case["repo"] == "click" else "src/jinja2"
        _snapshot(repo, case[revision], root, [package])
        if source is not None:
            (root / case["file"]).write_text(source)
        env = {"HOME": directory, "TMPDIR": directory, "PYTHONHASHSEED": "0",
               "PYTHONPATH": str(root / "src"), "LANG": "en_US.UTF-8", "PATH": "/usr/bin:/bin"}
        wrapper = """import sys, ast
def block(event, args):
    if event in {"subprocess.Popen", "os.system", "os.posix_spawn", "os.exec",
                 "socket.connect", "socket.getaddrinfo", "socket.bind"}:
        raise PermissionError(event)
sys.addaudithook(block)
ran = False
def trace(frame, event, arg):
    global ran
    if event == "line" and frame.f_code.co_filename == "<probe>" and frame.f_lineno in lines:
        ran = True
    return trace
script = sys.stdin.read()
lines = {n.lineno for n in ast.walk(ast.parse(script)) if isinstance(n, ast.Assert)}
sys.settrace(trace)
exec(compile(script,"<probe>","exec"), {"__name__":"__main__"})
sys.settrace(None)
if ran: print("probe-complete")
"""
        try:
            result = subprocess.run([sys.executable, "-B", "-c", wrapper], input=code.encode(),
                                    env=env, cwd=root, capture_output=True, timeout=6)
        except subprocess.TimeoutExpired:
            return "timeout"
        if result.returncode == 0:
            return "pass" if result.stdout.endswith(b"probe-complete\n") else "invalid"
        if b"AssertionError" in result.stderr:
            return "assertion"
        return "exception" if b'File "<probe>"' in result.stderr else "error"


def original(repo, case, rev="fix"):
    return _git(repo, "show", case[rev] + ":" + case["file"]).decode()


def affected_units(fixed, other):
    functions = [node for node in ast.parse(fixed).body
                 if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef))]
    units = set()
    matcher = SequenceMatcher(None, fixed.splitlines(), other.splitlines(), autojunk=False)
    for op, lo, hi, _, _ in matcher.get_opcodes():
        if op == "equal":
            continue
        for line in range(lo + 1, max(hi, lo + 1) + 1):
            unit = next((n.lineno for n in functions if n.lineno <= line <= n.end_lineno), None)
            units.add(unit)
    return units


def replacement(repo, case, answer):
    source = original(repo, case)
    old, new = answer.get("old"), answer.get("new")
    if not isinstance(old, str) or not isinstance(new, str) or not old.strip() or old == new:
        return None
    if source.count(old) != 1:
        return None
    changed = source.replace(old, new, 1)
    try:
        ast.parse(changed)
    except (SyntaxError, ValueError):
        return None
    return changed if changed != original(repo, case, "base") else None


def patch(repo, case, source):
    files = _git(repo, "diff", "--name-only", case["base"], case["fix"], "--", "src").decode().splitlines()
    diff = []
    for file in files:
        before = _git(repo, "show", case["base"] + ":" + file).decode()
        after = source if file == case["file"] else _git(repo, "show", case["fix"] + ":" + file).decode()
        diff.extend(unified_diff(before.splitlines(True), after.splitlines(True),
                                 fromfile="a/" + file, tofile="b/" + file, n=5))
    return "".join(diff)


def validate_variant(repo, case, answer, controls):
    source = replacement(repo, case, answer)
    if source is None:
        return {"status": "invalid"}
    fixed = original(repo, case)
    if affected_units(fixed, source).isdisjoint(affected_units(fixed, original(repo, case, "base"))):
        return {"status": "outside_change"}
    witness = answer.get("code")
    outcomes = [probe(repo, case, witness, "base"), probe(repo, case, witness, "fix"),
                probe(repo, case, witness, "fix", source)]
    result = {"status": "unverified", "witness": outcomes}
    if outcomes[:2] != ["pass", "pass"] or outcomes[2] not in {"assertion", "exception"}:
        return result
    try:
        scores = suite(repo, case, source)
    except (RuntimeError, subprocess.TimeoutExpired):
        return dict(result, status="suite_error")
    if scores.keys() != controls["fix"].keys():
        return dict(result, status="collection_changed")
    broken = [k for k, v in scores.items() if v != controls["fix"][k]]
    return dict(result, status="caught" if broken else "survived", broken=broken)


def evaluate_checks(repo, case, rows, source=None):
    results = {}
    for row in rows:
        code = (row["answer"] or {}).get("code")
        if row["status"] != "completed":
            status = ["incomplete"]
        elif source is None:
            status = [probe(repo, case, code, "base"), probe(repo, case, code, "fix")]
        else:
            status = [probe(repo, case, code, "fix", source)]
        results[row["id"]] = status
    return results


def main():
    p = argparse.ArgumentParser()
    p.add_argument("click", type=Path)
    p.add_argument("jinja", type=Path)
    p.add_argument("directory", type=Path)
    p.add_argument("name")
    p.add_argument("sha")
    args = p.parse_args()
    folder, name = args.directory, args.name
    cases = {c["id"]: c for c in load(folder, "frozen")}
    answers = reviewed(folder, name, args.sha)
    controls = load(folder, "controls")
    ids = sorted({r["id"].split("/")[0] for r in answers})

    def evaluate(key):
        case = cases[key]
        repo = getattr(args, case["repo"])
        batch = [r for r in answers if r["id"].startswith(key + "/")]
        if name.endswith("-check"):
            return key, evaluate_checks(repo, case, batch)
        if not re.fullmatch(r"(pilot|extension)-variant-[123]", name) or len(batch) != 1:
            raise ValueError("Invalid variant plan")
        return key, validate_variant(repo, case, batch[0]["answer"] or {}, controls[key])

    with ThreadPoolExecutor(max_workers=3) as pool:
        results = dict(pool.map(evaluate, ids))
    save(folder, name + "-grades", results)
    if name.endswith("-check"):
        from collections import Counter
        print(Counter(tuple(status) for data in results.values() for status in data.values()))
    else:
        print({k: v["status"] for k, v in results.items()})


if __name__ == "__main__":
    main()
