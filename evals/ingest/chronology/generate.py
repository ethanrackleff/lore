"""Build paired, cutoff-only test-writing requests from the verified public inventory."""

import argparse
import ast
import hashlib
import json
from pathlib import Path
import subprocess

HERE = Path(__file__).resolve().parent
TARGETS = json.loads((HERE / "targets.json").read_text())
FOCUS = ("a representative input", "an edge case", "an interaction with a related public API")
INSTRUCTIONS = (
    "Write one durable behavioral regression test for the supplied Python library snapshot. "
    "Use the public interface where possible. Test what a caller can observe. "
    "Return JSON with code (a short self-contained Python script, no markdown) and reason "
    "(one sentence naming the behavior). Include imports and one or more concrete asserts "
    "executed at module level. No version checks, tautologies, exact full help text, private "
    "source inspection, file access, subprocesses, shell commands, network, environment edits, "
    "pytest, module patching, dynamic Python execution or hardcoded paths. Use only the library, "
    "markupsafe and basic standard-library types. In-memory templates and click.testing.CliRunner "
    "are allowed. If no useful safe assertion is possible, return an empty code string. "
    "Work only from this snapshot, with no assumptions about later releases."
)


def git(repo, *args):
    return subprocess.check_output(["git", "-C", str(repo), *args]).decode().strip()


def digest(data):
    return hashlib.sha256(data).hexdigest()


def excerpt(repo, revision, package, symbol):
    module, *path = symbol.split(".")
    filename = f"src/{package}/{module}.py"
    source = git(repo, "show", revision + ":" + filename)
    node = ast.parse(source)
    for name in path:
        node = [n for n in node.body if getattr(n, "name", None) == name][-1]
    lines = source.splitlines()
    start = min([node.lineno] + [deco.lineno for deco in node.decorator_list])
    text = "\n".join(lines[start - 1:node.end_lineno])
    if len(text) > 4400:
        text = text[:2900].rsplit("\n", 1)[0] + "\n...\n" + text[-1450:].split("\n", 1)[-1]
    return f"{package}.{symbol} in {filename}\n{text}"


def requests(project, pr, source, synopsis):
    for arm in ("none", "history"):
        for repeat, focus in enumerate(FOCUS, 1):
            prompt = f"Target {focus}.\n{source}"
            if arm == "history":
                prompt += "\nPrior engineering decision to preserve:\n" + synopsis
            body = dict(model="gpt-5.4-2026-03-05", instructions=INSTRUCTIONS, input=prompt + "\nReturn JSON.",
                        max_output_tokens=1800, reasoning={"effort": "low"}, store=False, tools=[],
                        text={"format": {"type": "json_object"}})
            yield dict(id=f"chronology/{project}/{pr}/{arm}/{repeat}", body=body)


def plan(repos, inventory):
    jobs = []
    for name, target in TARGETS.items():
        repo, rev = repos[name], target["revision"]
        if git(repo, "rev-parse", target["release"] + "^{commit}") != rev:
            raise ValueError("Unexpected tag")
        ancestors = set(git(repo, "rev-list", rev).splitlines())
        cutoff = int(git(repo, "show", "-s", "--format=%ct", rev))
        eligible = {}
        for item in inventory[name]:
            key, sha = item["keywords"].split()
            if sha not in ancestors or int(git(repo, "show", "-s", "--format=%ct", sha)) > cutoff:
                continue
            pr = key.removeprefix("pallets/" + name + "#")
            if not pr.isdigit() or pr in eligible:
                raise ValueError("Ambiguous historical source")
            eligible[pr] = item["synopsis"]
        if eligible.keys() != target["symbols"].keys():
            raise ValueError(f"Unexpected historical coverage for {name}")
        for pr, symbol in target["symbols"].items():
            source = excerpt(repo, rev, "jinja2" if name == "jinja" else name, symbol)
            jobs.extend(requests(name, pr, source, eligible[pr]))
    return sorted(jobs, key=lambda j: digest(("lore-time-1:" + j["id"]).encode()))


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("click", type=Path)
    p.add_argument("jinja", type=Path)
    p.add_argument("inventory", type=Path)
    p.add_argument("destination", type=Path)
    args = p.parse_args()
    jobs = plan(vars(args), json.loads(args.inventory.read_text()))
    payload = (json.dumps(jobs, ensure_ascii=False, separators=(",", ":")) + "\n").encode()
    with args.destination.open("xb") as output:
        output.write(payload)
    print(len(jobs), digest(payload))
