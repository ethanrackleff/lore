# Click with a live Notion vault

This pilot preceded the [24-issue study](STUDY.md). Its seven-record snapshot and results are separate.

December 24, 2026 · Three issues · 27 independent requests to `gpt-5.4-mini-2026-03-17`

**This pilot found no improvement from automatic retrieval.** The three repeats per issue measure variation in the model's replies. Only three distinct issues were sampled, all previously studied, so the results cannot establish a general benefit or harm.

| Issue                                                                  | Eligible decisions | Top result                                          | Intended PR                                         | No memory |    Lore | Hand-selected |
| ---------------------------------------------------------------------- | -----------------: | --------------------------------------------------- | --------------------------------------------------- | --------: | ------: | ------------: |
| [Stdin iteration #2939](https://github.com/pallets/click/issues/2939)  |                  5 | [#2800](https://github.com/pallets/click/pull/2800) | [#2934](https://github.com/pallets/click/pull/2934) |       3/3 |     3/3 |           3/3 |
| [Parameter source #3458](https://github.com/pallets/click/issues/3458) |                  7 | [#3404](https://github.com/pallets/click/pull/3404) | #3404                                               |       3/3 |     1/3 |           2/3 |
| [Terminal colors #3572](https://github.com/pallets/click/issues/3572)  |                  7 | [#2969](https://github.com/pallets/click/pull/2969) | #2969                                               |       0/3 |     0/3 |           0/3 |
| **Upstream passes**                                                    |                    |                                                     |                                                     |   **6/9** | **4/9** |       **5/9** |
| **Also passed supplemental checks**                                    |                    |                                                     |                                                     |   **2/9** | **2/9** |       **5/9** |

The intended memory ranked first for two issues and second for the other. In #2939, both `click.file` and `file` favored the same shell-completion decision. The intended prompt-EOF decision matched `clirunner` and `input` and lost the tie on query order. All nine patches passed the selected upstream checks for that issue, but only one baseline patch, two Lore patches and all three hand-selected patches also preserved prompt abort behavior.

For #3458 and #3572, the two memory conditions had identical prompt hashes. Their results can differ through sampling alone. In particular, the difference in upstream passes between the two memory conditions came entirely from #3458. There is no basis to attribute that difference to the one retrieval miss.

| Condition     | Fixed all original failures | Patches breaking existing tests | Invalid edits | Generation time | Input tokens | Output tokens |
| ------------- | --------------------------: | ------------------------------: | ------------: | --------------: | -----------: | ------------: |
| No memory     |                         9/9 |                               3 |             0 |          47.1 s |        8,226 |         6,494 |
| Lore          |                         5/9 |                               3 |             0 |          54.3 s |        8,529 |         7,888 |
| Hand-selected |                         6/9 |                               1 |             1 |          44.3 s |        8,550 |         6,451 |

The controls reproduced eight failing tests before the fixes and 1,357 passing checks after the fixes across the three snapshots. Timings sum model request durations and exclude retrieval and grading. The 27 calls used 25,305 input and 20,833 output tokens, about $0.113 at [standard uncached rates](https://developers.openai.com/api/docs/models/gpt-5.4-mini). The ledger reserved $0.81 for this batch. The reviewed answer file has SHA-256 `30b52bd569012faf43fac49058941eb7024c2b85e01eaf933b3fc4d91f8fb970`.

## What the comparison measures

For each of [three resolved issues](cases.json), GPT-5.4 mini saw the same bug report and numbered pre-fix source excerpts in each condition. The baseline received no memory. The Lore condition received the highest-ranked eligible Notion synopsis. The hand-selected condition used the earlier PR chosen in the [original replay](README.md), also read from Notion. A search miss omits the history section. A failed or incomplete search stops the experiment.

Each condition ran three times per issue, in shuffled order. The primary outcome requires fixing every original failure while matching the maintainers on all selected tests. A regression means at least one previously passing check failed. Invalid patches count as unsuccessful. Two [supplemental checks](probes.py) from the first experiment cover prompt aborts and competing flags. They were fixed before this second run and are reported separately.

## How the memories reached the model

1. A human reviewed and approved [seven summaries](decisions.json) of merged public PRs for an isolated ClickSandbox project. Each Notion decision includes the upstream PR and evidence at the merge commit. The four earlier importer previews produced no usable candidates. The records were curated and written through the Notion connector. This measures retrieval and coding with reviewed records. It does not evaluate automatic extraction.
2. The runner uses Lore's search planner to extract up to eight distinct terms of at least four characters per issue, excluding the package name. It calls `MemoryService.searchWithMeta` in `contains` mode for each term. One inventory query and 23 distinct term queries were executed through the connected Notion account. Only accepted manual decisions explicitly assigned to the project qualify. Notion checks the title, keywords and synopsis. The restricted RunTool semantic endpoint is outside this experiment.
3. The runner verifies the complete inventory, project, decision dates, source hashes and exact public text. It discards sources merged after the issue opened and verifies ancestry against the immediate pre-fix checkout before combining ranks with Lore's `mergePlannedSearchResults`. Five records qualified for the earliest issue, and seven each for the others. The target PRs, later comments and target tests are excluded from prompts.
4. The frozen search results are reused across repeats. Local files retain the queries, candidate order, selected page IDs and prompt hashes. The model only receives the verified synopsis alongside the report, source and instructions. No vault links or other page content are sent. All requests use the same pinned model, output limit, reasoning effort and [shared spending guard](../coding/OPENAI.md#shared-spending-limit).
5. The grader runs each reviewed patch in a fresh copy of the source with the merged test modules. The pre-fix control must fail the expected tests and the maintainer control must pass them. The issue selection and editable regions were known to the evaluator. Public code may have appeared in model training.

## Reproduce

Use the Click clone and Python environment from [the replay setup](README.md#reproduce). The vault must already contain the seven approved records with exact titles, synopses and dates. Set Keywords to `pallets/click#<pr> <sha>` and use the accepted status, decision kind and manual source. The runner reads the vault without changing it.

With a configured Lore credential, use the direct data-source path. Pick new file names for each run. Inspect the printed eligibility and ranking before spending money.

```sh
replay=evals/ingest/replay
vault() { node_modules/.bin/vite-node "$replay/vault-cli.mjs" "$run/click" "$@"; }
vault --live "$run/snapshot.json"
vault --preview "$run/snapshot.json"
vault --openai "$run/snapshot.json" "$run/answers.jsonl"
vault --audit "$run/snapshot.json" "$run/answers.jsonl"
"$run/venv/bin/python" -B "$replay/grade.py" "$run/click" "$run/answers.jsonl" --vault
```

The connector path used for this run replaces only the live capture step. Run `vault --requests "$run/queries.json" "$PROJECT_ID" "$MEMORIES_DATA_SOURCE_ID"` using hyphenated IDs. Execute each generated request as the Notion connector's query-data-sources `data` argument. Preserve the two IDs in the resulting JSON and replace `requests` with `responses`, each containing the original `request`, `results` and `has_more`. Run `vault --connector "$run/snapshot.json" "$run/responses.json"`. This uses the same Lore service to generate the filters and materialize the returned rows. Keep these files private.

Review the diffs before executing generated code. Use a disposable network-restricted environment without secrets. Set `REVIEWED_SHA256` to the printed digest of the exact reviewed batch.

```sh
"$run/venv/bin/python" -B "$replay/grade.py" "$run/click" "$run/answers.jsonl" --vault --reviewed-sha256 "$REVIEWED_SHA256" > "$run/official.json"
"$run/venv/bin/python" -B "$replay/grade.py" "$run/click" "$run/answers.jsonl" --vault --reviewed-sha256 "$REVIEWED_SHA256" --diagnostics > "$run/probes.json"
```
