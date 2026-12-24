# Can prior engineering decisions help reproduce real fixes in Click?

The [paired experiment](CONTRAST.md) tests whether a selected historical decision helps the model write a repair or choose between two plausible fixes. It includes an offline check against earlier responses.

The [expanded study](EXPANDED.md) compares automatic retrieval on an ordinary sample with targeted use of prior constraints on a separate sample. It reports the hosted and Codex trials separately.

The [prospective follow-up](PROSPECTIVE.md) records the decisions before examining the fixes on ten new issues.

See [when to supply a memory](USEFULNESS.md) for the blinded review and replay of both larger studies.

The [memory format comparison](FORMATS.md) tests revised notes on 20 fresh tasks. The [24-issue study](STUDY.md) and [three-issue vault pilot](VAULT.md) used live Notion records. The initial experiment below supplied notes from Git directly.

December 24, 2026 · [Pallets Click](https://github.com/pallets/click) · GPT-5.4 mini · 3 resolved issues · 27 repair attempts

**We found no consistent advantage from supplying earlier PR history.** Six of nine unaided attempts and five of nine attempts in each note condition matched the maintainer's results on the selected upstream tests. Only three independent issues were sampled. Repeating each prompt three times measures response variability and does not increase the number of issues.

## Selected upstream tests

| Prior decision                                                        | Report and maintainer fix                                                                                                     | Failing checks before fix | Passing checks after fix | No note | Unrelated | Relevant |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------: | -----------------------: | ------: | --------: | -------: |
| [#2934, prompt EOF](https://github.com/pallets/click/pull/2934)       | [#2939, stdin iteration](https://github.com/pallets/click/issues/2939) → [#2940](https://github.com/pallets/click/pull/2940)  |                         3 |                      305 |     3/3 |       3/3 |      3/3 |
| [#3404, competing flags](https://github.com/pallets/click/pull/3404)  | [#3458, parameter source](https://github.com/pallets/click/issues/3458) → [#3484](https://github.com/pallets/click/pull/3484) |                         3 |                      683 |     3/3 |       2/3 |      2/3 |
| [#2969, readline editing](https://github.com/pallets/click/pull/2969) | [#3572, ANSI colors](https://github.com/pallets/click/issues/3572) → [#3653](https://github.com/pallets/click/pull/3653)      |                         2 |                      369 |     0/3 |       0/3 |      0/3 |
| **Total**                                                             |                                                                                                                               |                     **8** |                **1,357** | **6/9** |   **5/9** |  **5/9** |

A pass required fixing every failing test and matching the maintainers' outcomes on the other tests in those modules. The 1,357 count sums passing checks across three historical snapshots. It excludes skipped and expected-failure cases and deselected stress tests. No test changes were permitted in model answers. An offline regrade produced identical outcomes.

| Condition      | Fixed all original failures | Attempts breaking existing checks | Invalid response | Total generation seconds | Input tokens | Output tokens |
| -------------- | --------------------------: | --------------------------------: | ---------------: | -----------------------: | -----------: | ------------: |
| No note        |                         8/9 |                                 2 |                1 |                     32.9 |        8,226 |         5,492 |
| Unrelated note |                         6/9 |                                 2 |                0 |                     34.0 |        9,153 |         5,747 |
| Relevant note  |                         6/9 |                                 2 |                0 |                     30.3 |        8,874 |         5,161 |

Individual failures sometimes had a large impact. One relevant-note response referenced a nonexistent enum member and broke 591 previously passing checks. One unrelated response used an unimported helper and broke 102. Those counts reflect two faulty patches, not hundreds of independent observations.

## How close were the patches?

After scoring, we added [two behavioral probes](probes.py) to distinguish fixes that passed the selected tests but differed from the maintainers' behavior. Both probes passed on the pre-fix and merged revisions. These exploratory checks were chosen after inspecting the patches. They do not change the original score.

- **Standard input.** The upstream fix restored normal file iteration and converted exhausted input into an EOF error only inside prompt handlers. All nine patches fixed iteration. Two kept the expected exit code but leaked a different exception and lost the normal abort message. All three relevant-note patches preserved both behaviors.
- **Competing flags.** The upstream fix temporarily exposed the current source during conversion and restored the winning source when a flag lost. Of seven official passes, only one retained the environment variable as the source when another flag supplied a default. It was in the unrelated condition.
- **ANSI colors.** The upstream fix respected both the target stream and Click's active color policy. Some patches stripped ANSI codes even when color was requested. Others missed the runner's color setting entirely. No attempt passed the full selected test set for this issue.

Eight of 16 official passes failed a supplemental check. Retaining the original requirements and adding the probes leaves 2/9 unaided, 3/9 unrelated and 3/9 relevant. Relevant history did no better than unrelated history under this exploratory measure either.

## What the experiment isolates

Click publishes [contribution and testing practices](https://click.palletsprojects.com/en/stable/contributing/) and has traceable issues, merge commits and regression tests. The cases were manually selected for those properties. The [manifest](cases.json) records the issue summaries, earlier PRs, exact pre-fix revisions, target commits, editable regions and test modules.

1. For each issue, the runner verifies that the earlier PR was merged before the report, that its commit is an ancestor of the pre-fix source and that the source is the first parent of the target merge. The target PR was available to the evaluator for selecting locations and grading. The coding model saw only a paraphrase of the issue, numbered pre-fix excerpts and the assigned context. Model pretraining exposure to public code cannot be ruled out.
2. The runner derives notes from each earlier PR's committed changelog additions and the first paragraph of the first added test docstring, when present. The unrelated control uses [Click #2271](https://github.com/pallets/click/pull/2271) on deprecation messages. Note lengths differ. A person selected the historical PRs, so this tests the usefulness of supplied context with the edit location already narrowed. It does not test autonomous PR retrieval or whole-repository navigation.
3. Lore's default GitHub importer was checked separately in read-only mode. It found no explicit decision for #2934, #2969 or #2271 and held #3404 for a context gap. No current PR conversation, later comment, Notion page, target patch or target regression test was sent to the coding model. The benchmark used the immutable merge-time notes described above. No memory was approved or written to a vault.
4. Three repetitions per issue and condition ran as fresh Responses API calls in hash-shuffled order with seed 936. All used `gpt-5.4-mini-2026-03-17`, low reasoning effort, a 90-second timeout and 1,536 output tokens. There were no follow-up prompts or test feedback. The answer format allowed line edits in the displayed regions of one file. The evaluator inspected the proposed edits before running pytest.
5. The Python grader checked the upstream test modules from the merged fix against the exact pre-fix sources, the maintainer version, then each reviewed submission. In #2940 this includes a corrected existing assertion that previously tolerated an erroneous abort. The selected modules, interpreter and dependency versions were held constant within each case.

The 27 completed requests consumed 26,253 input and 16,400 output tokens, about $0.0935 at [standard uncached prices](https://developers.openai.com/api/docs/models/gpt-5.4-mini). The first attempted request returned HTTP 400 before generation. The JSON instruction was then added to the input for all 27 attempts. The [shared ledger](../coding/OPENAI.md#shared-spending-limit) retained all 28 reservations, totaling $0.84. Reservations are safety allowances, not invoiced charges.

## Reproduce

Use Node 22 and Python 3.12 from the Lore checkout. Keep the public Click clone and Python environment outside the Lore workspace. The preview reads local Git objects and does not call the API. The hosted run requires the existing Lore OpenAI configuration. Always use a fresh output filename.

```sh
run=$(mktemp -d)
git clone --no-checkout https://github.com/pallets/click.git "$run/click"
python3.12 -m venv "$run/venv"
"$run/venv/bin/python" -m pip install --only-binary=:all: pytest==8.4.2
node evals/ingest/replay/click.mjs "$run/click"
node evals/ingest/replay/click.mjs "$run/click" --openai "$run/answers.jsonl"
node evals/ingest/replay/click.mjs "$run/click" --audit "$run/answers.jsonl"
"$run/venv/bin/python" -B evals/ingest/replay/grade.py "$run/click" "$run/answers.jsonl"
```

The last command displays diffs and a digest without running the patches. Review every diff. Generated Python is untrusted. Use a disposable, network-restricted environment without secrets. Temporary directories and a minimal environment alone do not provide security isolation. Set `REVIEWED_SHA256` to the exact digest printed for the reviewed file before running the two grades.

```sh
"$run/venv/bin/python" -B evals/ingest/replay/grade.py "$run/click" "$run/answers.jsonl" --reviewed-sha256 "$REVIEWED_SHA256" > "$run/official.json"
"$run/venv/bin/python" -B evals/ingest/replay/grade.py "$run/click" "$run/answers.jsonl" --reviewed-sha256 "$REVIEWED_SHA256" --diagnostics > "$run/diagnostics.json"
```

The original reviewed answer file had SHA-256 `7d2af7e8d1816254e17bd66fc60ac5cfc7d088660c7751d34e41c99f0dffc203`. Responses vary across runs. Local answer and grade files stay under the Git-ignored `evals/results/` directory.
