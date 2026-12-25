"""Link merged GitHub PRs to default-branch integration commits in first-parent order."""

from collections import Counter
import re
import subprocess

from prepare import CUT, PROJECTS, git, load, parser, save


def has(repo, sha):
    return bool(re.fullmatch(r"[a-f0-9]{40}", sha)) and subprocess.run(
        ["git", "-C", str(repo), "cat-file", "-e", sha + "^{commit}"], stderr=subprocess.DEVNULL,
    ).returncode == 0


def files(repo, project, parent, sha):
    names = git(repo, "diff", "--name-only", parent, sha, "--", project, "src/" + project).splitlines()
    paths = [f for f in names if f.endswith(".py")]
    if paths and all(f.split("/")[-1] in {"__about__.py", "__meta__.py", "__init__.py", "_version.py"}
                     for f in paths):
        diff = git(repo, "diff", "-U0", parent, sha, "--", *paths)
        lines = [s[1:].strip() for s in diff.splitlines() if s.startswith(("+", "-"))
                 and not s.startswith(("+++", "---")) and s[1:].strip()]
        if lines and all(re.match(r"(?:__version|VERSION|version|\d+[,.)])", line) for line in lines):
            return []
    return paths


def patch_id(repo, sha):
    diff = subprocess.check_output(["git", "-C", str(repo), "show", "--pretty=format:", sha])
    return subprocess.check_output(["git", "patch-id", "--stable"], input=diff).split()[:1]


def integration_base(repo, info, preceding, parent):
    head, merge = info["head"], info["merge"]
    if not preceding or not has(repo, head):
        return parent, 1
    chain = git(repo, "rev-list", "--first-parent", "--max-count=" + str(len(preceding) + 1), head).splitlines()
    count = 0
    for earlier, integrated in zip(chain, [merge, *reversed(preceding)]):
        if earlier == integrated:
            break
        if git(repo, "show", "-s", "--format=%s", earlier) != git(repo, "show", "-s", "--format=%s", integrated):
            break
        signature = patch_id(repo, earlier)
        if not signature or signature != patch_id(repo, integrated):
            break
        count += 1
    if count < 2:
        return parent, 1
    return git(repo, "rev-parse", merge + "~" + str(count)), count


def panel(repo, project, metadata, tip, limit=60):
    cutoff = CUT[project][1]
    history = git(repo, "rev-list", "--first-parent", "--reverse", cutoff + ".." + tip).splitlines()
    if not history or git(repo, "rev-parse", history[0] + "^1") != cutoff:
        raise ValueError("Cutoff is not on the default first-parent path")
    mapped = {r["merge"]: r for r in metadata}
    selected = []
    counts = Counter()
    parent = cutoff
    pending = []
    for revision in history:
        info = mapped.get(revision)
        if not info:
            pending.append(revision)
        else:
            base, length = integration_base(repo, info, pending, parent)
            counts["unmapped_commits"] += len(pending) + 1 - length
            pending = []
            paths = files(repo, project, base, revision)
            if not paths:
                counts["no_runtime_change"] += 1
            else:
                selected.append(dict(number=info["number"], merged=info["merged"], head=info["head"],
                                     base=base, revision=revision, commits=length, files=paths))
                if len(selected) == limit:
                    break
        parent = revision
    if len({c["number"] for c in selected}) != len(selected):
        raise ValueError("Duplicate PR")
    return dict(tip=tip, cutoff=cutoff, skipped=dict(counts), prs=selected)


def intermediate(repo, project, item, seen=()):
    head = item["head"]
    if not has(repo, head):
        return dict(reason="head_unavailable")
    branch = git(repo, "merge-base", item["base"], head)
    cutoff = CUT[project][1]
    if git(repo, "merge-base", cutoff, branch) != cutoff:
        return dict(reason="branch_before_cutoff")
    commits = git(repo, "rev-list", "--first-parent", "--reverse", branch + ".." + head).splitlines()
    if not commits:
        return dict(reason="head_already_integrated")
    for rev in commits:
        if rev == head:
            break
        if rev in seen:
            continue
        parents = git(repo, "rev-list", "-1", "--parents", rev).split()[1:]
        if len(parents) != 1:
            continue
        parent, = parents
        paths = files(repo, project, parent, rev)
        if paths and git(repo, "merge-base", cutoff, parent) == cutoff:
            return dict(base=parent, revision=rev, files=paths, branch_base=branch)
    return dict(reason="no_earlier_runtime_commit")


if __name__ == "__main__":
    p = parser()
    p.add_argument("metadata", type=str)
    p.add_argument("--intermediate", action="store_true")
    args = p.parse_args()
    source = load(args.metadata)
    result = {}
    for project in PROJECTS:
        repo = vars(args)[project]
        part = panel(repo, project, source[project]["rows"], source[project]["tip"])
        if args.intermediate:
            seen = set()
            for item in part["prs"]:
                item["early"] = intermediate(repo, project, item, seen)
                if "revision" in item["early"]:
                    seen.add(item["early"]["revision"])
        print(project, len(part["prs"]), part["skipped"],
              Counter(r.get("early", {}).get("reason", "available") for r in part["prs"]))
        result[project] = part
    save(args.output, result)
