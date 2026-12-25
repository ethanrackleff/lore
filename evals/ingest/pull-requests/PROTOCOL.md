# Replaying historical decisions on later pull requests

[Final findings](README.md) · [Decisions for Packaging](packaging.json) · [Decisions for Python-Markdown](markdown.json) · [Evidence](results.json)

## Order of work

1. Record the inclusion rule and pick 20 source-linked decisions per repository using only the ancestry of [Packaging 22.0](https://github.com/pypa/packaging/tree/22.0) and [Python-Markdown 3.3.7](https://github.com/Python-Markdown/markdown/tree/3.3.7). These were curated for testable behavior. Each has a supporting excerpt from the original change and a source location and maintainer example available at cutoff.
2. Verify each source and build matched requests with [prepare.py](prepare.py). Both groups see the API and at most 1,450 characters of implementation. Only the history group sees the decision. The three attempts ask about equivalent inputs, a boundary and a gap in a maintainer example, respectively. Only attempt three includes that example. Shuffle by a fixed digest of the assignment ID. The writer received no later code or PR information. Public code may have appeared in model training.
3. Generate once with `gpt-5.4-2026-03-05`, low reasoning effort and a 1,050-token output limit. Tools and response storage were disabled. The [shared audit](../prevention/audit.mjs) verified the requests and receipts. Keep raw responses and local billing records outside Git. The public [suite](suite.json) contains usage, digests, admission outcomes and every accepted script.
4. Review and screen scripts, then require an executed assertion and two passes on the original release. [freeze.py](freeze.py) rejected 13 incomplete responses, 20 assertion failures and one exception. Of 206 admitted instances, 204 have distinct source text. No check survived for Markdown decision 13 about indentation in admonition lists. Freeze the suite before inspecting later PRs.
5. Identify subsequent integrations and available branch revisions. Run each project's entire frozen suite on both sides of each change. Count a new alert only when a passing check begins failing. Reuse results for identical revisions. A failure would need review for intended behavior, reproduction, evidence of repair and comparison with the original suite before receiving credit.
6. Independently look for later changes that restored lost behavior. Keep the four [examples](examples.json) separate from selection, prompts and scores. [witness.py](witness.py) checks ancestry and records outcomes before and after integration and repair, plus the early comparisons. We made no exhaustive inventory of regressions. Without any generated alerts, we could not measure review time per alert or estimate precision.

## Which changes count?

[github.json](github.json) contains public PR numbers, merge times, original heads and integration hashes. [cohort.py](cohort.py) walks the default branch in first-parent order and takes the first 60 identifiable merges per repository that change Python files in the library. It excludes documentation-only, test-only and version-only updates. The [selected changes](cohort.json) span December 8, 2022 through October 3, 2024 for Packaging and May 5, 2022 through June 18, 2025 for Markdown.

We excluded 32 Packaging and 48 Markdown PRs without a qualifying runtime edit. Twelve unmatched Packaging commits are outside the PR comparison. A single integration normally uses its first parent as the base. For four rebased Packaging PRs (#626, #634, #642 and #662), the merge hash identifies only the last commit. We matched consecutive commit subjects and stable Git patch IDs against the original branch and compared the full sequence with its parent.

For 42 Packaging and 38 Markdown PRs we could also compare the first distinct, single-parent runtime change before the original branch tip with its own parent. We skipped a shared branch commit already counted for another PR. The other 40 PRs had no qualifying earlier commit. This sample excludes rejected PRs and cannot recover overwritten revisions. It cannot show how developers would have reacted to a live warning.

[overlap.py](overlap.py) compares file paths after removing a leading `src/`, then compares the syntax trees of each selected function or class, including nested code and docstrings. File overlap alone is a weak measure of relevance. Three Markdown integrations touched the selected symbol for which no test passed admission.

## Verify the published data offline

From the Lore checkout, run the following with CPython 3.12. This needs no clone, vault, model or API key. The tests verify the frozen suite and panel digests, recompute the summary from per-revision evidence and check how the runner handles incomplete results.

```sh
u=evals/ingest/pull-requests
python3.12 -B -m unittest discover -s "$u" -p 'test_*.py'
```

## Reproduce from Git history

Use trusted repositories in a disposable environment without credentials. These commands execute historical Python code. The runner uses temporary source trees, restricted environments and separate processes. Its checks are not a security boundary. The recorded runs used macOS, Git and CPython 3.12.0 with POSIX `fork`. Operating system, optional packages, warning handling and interpreter version can change the upstream counts.

Start with two full clones, including tags. Fetch original PR heads before disconnecting from the network. If GitHub has removed or changed a ref, recover the exact object recorded in the manifest. The panel digest prevents silent substitutions. Use a fresh output folder for each invocation.

```sh
u=evals/ingest/pull-requests
out=$(mktemp -d)
pk="$out/packaging"
md="$out/markdown"
git clone --no-checkout https://github.com/pypa/packaging.git "$pk"
git clone --no-checkout https://github.com/Python-Markdown/markdown.git "$md"
for project in packaging markdown; do
  python3.12 - "$u/github.json" "$project" <<'PY' > "$out/$project.refs"
import json, sys
from pathlib import Path
for row in json.loads(Path(sys.argv[1]).read_text())[sys.argv[2]]["rows"]:
    n = row["number"]
    print(f"refs/pull/{n}/head:refs/lore/pull/{n}")
PY
  git -C "$out/$project" fetch --no-tags --stdin origin < "$out/$project.refs"
done
```

Use two separate environments for the projects' own tests. Markdown also used system libtidy and had no Pygments installed. The Packaging test runner uses pytest with third-party plugin autoload disabled. Markdown uses unittest discovery with the snapshot's own extension registrations. The original cutoffs passed 26,041 Packaging tests with one skip and 925 Markdown tests with 21 skips. The controls cover the runtime suites available locally, not the entire upstream CI matrix.

```sh
python3.12 -m venv "$out/pk-env"
python3.12 -m venv "$out/md-env"
"$out/pk-env/bin/python" -m pip install pytest==7.4.4 pretend==1.0.9 iniconfig==2.0.0 pluggy==1.5.0 packaging==22.0
"$out/md-env/bin/python" -m pip install PyYAML==6.0.2 pytidylib==0.3.2 packaging==22.0
```

The remaining steps run offline. Preparing a request file verifies the historical sources without sending anything. The expected request digest is `a7b1f7efdd3a7c21c08fc8b71ffab94db99bcec2b769b7d5eaf97b52e00d24af`. The committed tests make it unnecessary to regenerate responses. The replay and controls can resume from their respective output folders.

```sh
set -e
frozen=61a18e71a20055d7ab0e6866eca43baedd77c2a00a34786e338b1295704e3068
python3.12 -B "$u/prepare.py" "$pk" "$md" "$out/requests.json"
python3.12 -B "$u/cohort.py" "$pk" "$md" "$out/panel.json" "$u/github.json" --intermediate
python3.12 -c 'import json,sys; a,b=map(lambda f: json.load(open(f)),sys.argv[1:]); assert a==b' "$out/panel.json" "$u/cohort.json"
python3.12 -B "$u/replay.py" "$pk" "$md" "$out/snapshots" "$u/cohort.json" "$frozen"
python3.12 -B "$u/overlap.py" "$pk" "$md" "$out/overlap.json"
python3.12 -B "$u/witness.py" "$pk" "$md" "$out/witness.json"
"$out/pk-env/bin/python" -B "$u/controls.py" packaging "$pk" "$u/cohort.json" "$out/upstream" --early
"$out/md-env/bin/python" -B "$u/controls.py" markdown "$md" "$u/cohort.json" "$out/upstream" --early
python3.12 -B "$u/report.py" "$out" "$out/results.json"
```

The report includes one control per selected after-state. It excludes the two initial control runs from that denominator. Six Markdown merges and three early changes encountered repeated errors from deprecated registry methods. The other early failures were Markdown #1254 and Packaging #794. Markdown #1264 had an indentation error in `tests/test_apis.py` on its early revision. We verified the syntax error against that exact Git object and recorded it as a collection error. The four retrospective examples all had passing original suites at integration.
