"""Prepare four matched test writers using only evidence available at the cutoff."""

import argparse
import ast
import hashlib
import json
from pathlib import Path
import subprocess

HERE = Path(__file__).resolve().parent
CUT = {"attrs": ("21.4.0", "2de90143100e713d8ae6b5d1adb5e1e879af01fb"),
       "more": ("v8.12.0", "13608756d36e34b041b11dc4c955fd08d168e9dc"),
       "click": ("8.1.7", "874ca2bc1c30d93a4ac6e36a15ed685eafe89097")}
ARMS = ("plain", "memory", "behavior", "both")
FOCUS = ("a representative call", "a boundary case", "interaction with another supported feature")
GENERAL = (
    "Write one durable regression test for this Python library. Use only the supplied historical "
    "snapshot. Exercise a supported public interface. Return JSON containing code (a short, "
    "standalone script with imports and at least one executed assert), rule (one sentence), "
    "and risk (concrete mistake the test guards against). No pytest or unittest framework, "
    "module patching, file or network access, shell commands, environment edits, introspection "
    "of source, version checks, private internals, dynamic code execution or unbounded iteration. "
    "Use only the target library, basic Python standard library types or typing_extensions. "
    "Use finite inputs only, even for lazy APIs. Model a stream with a short generator that "
    "raises if read too far. Never create infinite iterators. Click CliRunner with in-memory "
    "input is allowed. If no safe assertion is possible, return "
    "an empty code string. No markdown. Do not infer features of later versions."
)
BEHAVIOR = (
    " Before writing the code, identify the caller's invariant. Name a plausible implementation "
    "mistake that breaks it. Construct contrasting inputs that would expose that mistake, including "
    "a nearby case beyond the literal example. Vary one meaningful dimension, such as omission "
    "versus an explicit value, independent objects versus a shared object, or equivalent input "
    "representations. Exercise both cases and assert their observable relationship, or compare "
    "to a small independent reference. Avoid exact wording, whitespace, ordering or implementation "
    "details unless required by the contract. Check the result the caller needs even if presentation changes."
)


def git(repo, *args):
    return subprocess.check_output(["git", "-C", str(repo), *args]).decode().rstrip()


def digest(data):
    return hashlib.sha256(data).hexdigest()


def load(path):
    return json.loads(Path(path).read_text())


def save(path, data):
    with Path(path).open("x") as f:
        json.dump(data, f, sort_keys=True, indent=2)
        f.write("\n")


def earlier_click(inventory):
    selected = {1301, 252, 996, 2093, 1020, 1587}
    result = []
    for item in load(inventory)["click"]:
        name, sha = item["keywords"].split()
        pr = int(name.split("#")[1])
        if pr not in selected:
            continue
        module, symbol = load(HERE.parent / "chronology/targets.json")["click"]["symbols"][str(pr)].split(".", 1)
        api = "click." + symbol.split(".")[0]
        result.append(dict(pr=pr, sha=sha, file=f"src/click/{module}.py", symbol=symbol,
                           api=api, decision=item["synopsis"]))
    return result


def snippet(repo, rev, row):
    text = git(repo, "show", rev + ":" + row["file"])
    node = ast.parse(text)
    for name in row["symbol"].split("."):
        node = [n for n in node.body if getattr(n, "name", None) == name][-1]
    start = min([node.lineno] + [x.lineno for x in node.decorator_list])
    value = "\n".join(text.splitlines()[start - 1:node.end_lineno])
    if len(value) > 3200:
        value = value[:2050].rsplit("\n", 1)[0] + "\n...\n" + value[-1070:].split("\n", 1)[-1]
    return value


def matched(name, row, excerpt):
    for arm in ARMS:
        instructions = GENERAL + (BEHAVIOR if arm in ("behavior", "both") else "")
        for i, focus in enumerate(FOCUS, 1):
            prompt = f"Test {row['api']} with {focus}.\nHistorical source excerpt:\n{excerpt}"
            if arm in ("memory", "both"):
                prompt += "\nDecision from earlier engineering work:\n" + row["decision"]
            body = dict(model="gpt-5.4-2026-03-05", instructions=instructions,
                        input=prompt + "\nReturn JSON.", max_output_tokens=1300,
                        reasoning={"effort": "low"}, store=False, tools=[], text={"format": {"type": "json_object"}})
            yield dict(id=f"prevention/{name}/{row['pr']}/{arm}/{i}", body=body)


def prepare(repos, inventory):
    jobs = []
    for name, (tag, rev) in CUT.items():
        repo = repos[name]
        if git(repo, "rev-parse", tag + "^{commit}") != rev:
            raise ValueError("Moved release")
        records = earlier_click(inventory) if name == "click" else load(HERE / (name + ".json"))
        expected = 6 if name == "click" else 12
        if len(records) != expected or len({r["pr"] for r in records}) != expected:
            raise ValueError("Incomplete historical inventory")
        ancestors = set(git(repo, "rev-list", rev).splitlines())
        for r in records:
            sha = r["sha"]
            if sha not in ancestors or int(git(repo, "show", "-s", "--format=%ct", sha)) > int(git(repo, "show", "-s", "--format=%ct", rev)):
                raise ValueError("Future decision")
            if name != "click":
                evidence = r["evidence"]
                if not evidence["quote"].strip() or evidence["quote"] not in git(repo, "show", sha + ":" + evidence["file"]):
                    raise ValueError("Unverified evidence")
            jobs.extend(matched(name, r, snippet(repo, rev, r)))
    return sorted(jobs, key=lambda j: digest(("prevention-v1:" + j["id"]).encode()))


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    for project in CUT:
        p.add_argument(project, type=Path)
    p.add_argument("inventory", type=Path)
    p.add_argument("output", type=Path)
    args = p.parse_args()
    jobs = prepare(vars(args), args.inventory)
    data = (json.dumps(jobs, ensure_ascii=False, separators=(",", ":")) + "\n").encode()
    with args.output.open("xb") as f:
        f.write(data)
    print(len(jobs), digest(data))
