# Do more detailed engineering memories improve Click repairs?

December 24, 2026 · [Pallets Click](https://github.com/pallets/click) · GPT-5.4 mini · 20 fresh tasks · 300 attempts

**Keep the approved summaries for now.** The labeled drafts and the original summaries each passed 19 of 60 attempts. The model passed 20 without memory. Adding labels to the same facts yielded three more passes than prose, but the difference was too uncertain to establish a benefit.

One warning stands out. **21 labeled attempts broke previously passing checks, compared with 10 unaided**. We selected the history for each task by hand to isolate how the same decision was presented. The [earlier study](STUDY.md) tested automatic retrieval on a different set of issues. Pooling the scores would mix two experiments.

## Repair outcomes

| Context           | All checks passed | Original failures fixed | Attempts with regressions | Invalid edits | Tasks solved at least once |
| ----------------- | ----------------: | ----------------------: | ------------------------: | ------------: | -------------------------: |
| No memory         |     20/60 (33.3%) |                      23 |                        10 |             7 |                      11/20 |
| Unrelated draft   |     15/60 (25.0%) |                      22 |                        14 |             8 |                       7/20 |
| Original synopsis |     19/60 (31.7%) |                      26 |                        16 |             6 |                       8/20 |
| Revised prose     |     16/60 (26.7%) |                      23 |                        16 |             9 |                       8/20 |
| Labeled draft     |     19/60 (31.7%) |                      25 |                        21 |             7 |                       9/20 |

Six labeled attempts fixed all the original failures but broke another check. Three unaided attempts did the same. Regressions also include patches that failed to fix the original bug. Invalid edits include seven incomplete responses across the five conditions. No attempt timed out or failed test collection.

The unaided baseline was 33.3%, below the intended 40–70% range despite the separate pilot reaching 66.7%. Eight tasks went unsolved across all 15 attempts each. We retained them in the analysis. On the 12 tasks with a separate issue report, the model passed 16/36 unaided (44.4%) and 12/36 with labeled notes (33.3%). On the eight tasks described by their fix PRs, it passed 4/24 unaided and 7/24 with labeled notes. The entire three-pass advantage there came from one task, #3901. These subgroups were examined after grading.

### How often did outcomes change?

A win means more successful attempts on a task for the first condition. Differences and intervals are in percentage points. The units for resampling are the 20 tasks.

| Comparison                 | Wins | Ties | Losses | Difference | Approximate 95% interval |
| -------------------------- | ---: | ---: | -----: | ---------: | -----------------------: |
| Labeled vs. original       |    4 |   12 |      4 |        0.0 |           −11.7 to +11.7 |
| Labeled vs. revised prose  |    3 |   15 |      2 |       +5.0 |            −5.0 to +16.7 |
| Revised prose vs. original |    4 |   13 |      3 |       −5.0 |            −20.0 to +8.3 |
| Labeled vs. no memory      |    3 |   11 |      6 |       −1.7 |           −16.7 to +15.0 |
| Labeled vs. unrelated      |    5 |   12 |      3 |       +6.7 |            −5.0 to +20.0 |
| Original vs. no memory     |    4 |   11 |      5 |       −1.7 |           −13.3 to +11.7 |
| Unrelated vs. no memory    |    1 |   14 |      5 |       −8.3 |             −18.3 to 0.0 |

In an exploratory comparison, labeled notes produced more regressions than no memory on seven tasks, fewer on one and the same count on twelve. The difference in regression rates was +18.3 points (approximate 95% interval +5.0 to +35.0). Empty defaults, exception handling and shell completion account for eight of the eleven excess regressions. These are multiple comparisons on a small, selected sample. The pattern deserves investigation before changing the default.

### What the patches show

- **[Translated deprecation labels](https://github.com/pallets/click/pull/3901).** All three labeled answers removed translation of the author’s text at both call sites. Each unaided answer changed only one site. The prose version passed once. This single task accounts for two of the three extra labeled passes over prose. The [earlier decision](https://github.com/pallets/click/pull/2271) concerns warnings, so this result alone cannot tell us why the model covered both sites.
- **[Empty defaults](https://github.com/pallets/click/issues/2500).** One unaided answer matched the maintainer’s change exactly. All three labeled attempts broke existing help output. The supplied [width rule](https://github.com/pallets/click/pull/1872) addresses indentation and gives no guidance about rendering an empty default. One draft was assigned to six formatting tasks. Excluding those six leaves 12/42 unaided and 11/42 labeled.
- **[Shell completion](https://github.com/pallets/click/issues/3277).** The maintainer’s fix writes the script and the completion response as bytes with different newline handling. Neither group solved it. All three labeled attempts broke previously passing tests. None of the unaided attempts did. A tie in success rate can hide a material difference in regressions.

We also checked how closely the reconstructed files matched the merged fixes. Labeled and unaided answers each reproduced the exact file seven times. Comparing `ast.dump(ast.parse(source))` with the same representation of the merged file ignores formatting and comments. All syntax tree matches came from just four tasks. These exploratory checks do not change the test-based grade.

**Next experiment.** Start with separately reported bugs and require a reviewer to name a specific behavior the historical decision protects before seeing the target fix. Mark related-but-uninformative memories separately. Freeze the selection, use a larger independent calibration set and retain the no-memory and unrelated controls. Keep regression rate alongside repair success. This tests whether knowing when to withhold a note matters more than how it is formatted.

## Results by task

Each score counts successes out of three. Where the PR itself describes the problem, it appears once as the report. The earlier PR supplies the original synopsis and both revisions. The [manifest](formats.json) also identifies the unrelated control for each task.

| Report                                                                              | Fix                                                 | Earlier PR                                          | None | Unrelated | Original | Prose | Labeled |
| ----------------------------------------------------------------------------------- | --------------------------------------------------- | --------------------------------------------------- | ---: | --------: | -------: | ----: | ------: |
| [#2356](https://github.com/pallets/click/issues/2356) · Hidden Choice metavar       | [#2365](https://github.com/pallets/click/pull/2365) | [#1872](https://github.com/pallets/click/pull/1872) |    0 |         0 |        0 |     0 |       0 |
| [#2500](https://github.com/pallets/click/issues/2500) · Empty string defaults       | [#2724](https://github.com/pallets/click/pull/2724) | [#1872](https://github.com/pallets/click/pull/1872) |    1 |         0 |        0 |     1 |       0 |
| [#2632](https://github.com/pallets/click/issues/2632) · Default flag in help        | [#2730](https://github.com/pallets/click/pull/2730) | [#1872](https://github.com/pallets/click/pull/1872) |    3 |         3 |        3 |     3 |       3 |
| [#2817](https://github.com/pallets/click/issues/2817) · Runner exception setting    | [#2818](https://github.com/pallets/click/pull/2818) | [#2523](https://github.com/pallets/click/pull/2523) |    2 |         1 |        0 |     0 |       0 |
| [#2865](https://github.com/pallets/click/issues/2865) · Stderr file descriptors     | [#3244](https://github.com/pallets/click/pull/3244) | [#1834](https://github.com/pallets/click/pull/1834) |    2 |         0 |        2 |     0 |       1 |
| [#2995](https://github.com/pallets/click/issues/2995) · Quoted Fish completions     | [#3013](https://github.com/pallets/click/pull/3013) | [#2041](https://github.com/pallets/click/pull/2041) |    2 |         2 |        3 |     1 |       1 |
| [#3111](https://github.com/pallets/click/issues/3111) · Negative flag omission      | [#3239](https://github.com/pallets/click/pull/3239) | [#3030](https://github.com/pallets/click/pull/3030) |    1 |         0 |        0 |     0 |       0 |
| [#3145](https://github.com/pallets/click/issues/3145) · Default lookup              | [#3224](https://github.com/pallets/click/pull/3224) | [#3030](https://github.com/pallets/click/pull/3030) |    1 |         0 |        0 |     1 |       1 |
| [#3277](https://github.com/pallets/click/issues/3277) · Zsh line endings            | [#3466](https://github.com/pallets/click/pull/3466) | [#1146](https://github.com/pallets/click/pull/1146) |    0 |         0 |        0 |     0 |       0 |
| [#3298](https://github.com/pallets/click/issues/3298) · Custom defaults in help     | [#3299](https://github.com/pallets/click/pull/3299) | [#2829](https://github.com/pallets/click/pull/2829) |    3 |         3 |        2 |     3 |       3 |
| [#3362](https://github.com/pallets/click/issues/3362) · Hyphenated usage            | [#3902](https://github.com/pallets/click/pull/3902) | [#1872](https://github.com/pallets/click/pull/1872) |    1 |         2 |        2 |     3 |       3 |
| [#3416](https://github.com/pallets/click/issues/3416) · Pager flags                 | [#3777](https://github.com/pallets/click/pull/3777) | [#1572](https://github.com/pallets/click/pull/1572) |    0 |         0 |        0 |     0 |       0 |
| [#3677](https://github.com/pallets/click/pull/3677) · Color validation              | Same PR                                             | [#1146](https://github.com/pallets/click/pull/1146) |    0 |         0 |        0 |     0 |       0 |
| [#3728](https://github.com/pallets/click/pull/3728) · Stable help order             | Same PR                                             | [#557](https://github.com/pallets/click/pull/557)   |    0 |         0 |        0 |     0 |       0 |
| [#3805](https://github.com/pallets/click/pull/3805) · Sentinel identity             | Same PR                                             | [#3030](https://github.com/pallets/click/pull/3030) |    1 |         1 |        3 |     0 |       2 |
| [#3860](https://github.com/pallets/click/pull/3860) · Positional help               | Same PR                                             | [#1872](https://github.com/pallets/click/pull/1872) |    0 |         0 |        0 |     0 |       0 |
| [#3865](https://github.com/pallets/click/pull/3865) · Abbreviated short help        | Same PR                                             | [#1872](https://github.com/pallets/click/pull/1872) |    3 |         3 |        3 |     3 |       2 |
| [#3878](https://github.com/pallets/click/pull/3878) · Echoed EOF                    | Same PR                                             | [#2934](https://github.com/pallets/click/pull/2934) |    0 |         0 |        0 |     0 |       0 |
| [#3884](https://github.com/pallets/click/pull/3884) · Environment hints             | Same PR                                             | [#2696](https://github.com/pallets/click/pull/2696) |    0 |         0 |        0 |     0 |       0 |
| [#3901](https://github.com/pallets/click/pull/3901) · Translated deprecation labels | Same PR                                             | [#2271](https://github.com/pallets/click/pull/2271) |    0 |         0 |        1 |     1 |       3 |

## Time, usage and budget

| Context           | Total generation seconds | Input tokens | Output tokens | Exact file matches | Syntax tree matches |
| ----------------- | -----------------------: | -----------: | ------------: | -----------------: | ------------------: |
| No memory         |                    210.9 |       43,869 |        29,815 |                  7 |                   7 |
| Unrelated draft   |                    226.9 |       48,918 |        32,448 |                  5 |                   5 |
| Original synopsis |                    213.0 |       45,930 |        30,671 |                  4 |                   5 |
| Revised prose     |                    226.2 |       48,303 |        32,024 |                  7 |                   7 |
| Labeled draft     |                    226.6 |       48,963 |        31,972 |                  7 |                   9 |

Generation times sum request durations across up to five concurrent workers and exclude grading. The 300 comparison calls used 235,983 input and 156,930 output tokens. The 18 calibration calls used 10,659 input and 6,776 output tokens in 52.6 seconds. At [standard uncached prices](https://developers.openai.com/api/docs/models/gpt-5.4-mini) of $0.75 and $4.50 per million input and output tokens respectively, the comparison cost an estimated $0.883 and calibration $0.038 before credits.

Across all experiments in this checkout, the 700 completed requests with recorded usage total 466,272 input and 340,668 output tokens, about $1.88 before credits, plus the sub-cent setup check. We excluded reused responses and counted the first four calibration tasks only once. The [guard](../coding/OPENAI.md#shared-spending-limit) reserves the maximum allowance per request, including an earlier rejected request. It has set aside $17.90 of the combined $20, including setup. The remaining $2.10 cannot fund another complete batch under that policy. These are local estimates and reservations. We did not inspect a provider invoice.

## How the comparison works

We checked all 23 accepted ClickSandbox rows against the original frozen inventory, including the synopsis, project, status, source and commit. We used 12 distinct decisions as the designated prior and 14 in total including unrelated controls. The [planner](formats.mjs) checks the decision date, verifies ancestry in the pre-fix checkout and checks all 66 cited excerpts in the [drafts](memory-drafts.json). The approved pages stayed unchanged. Only public text and code went to the model.

The experiment holds the task, code, model and selected decision fixed across the three relevant conditions. The original condition uses the approved Notion synopsis. The prose condition concatenates the five revised fields into a paragraph. The structured condition uses the same five strings in the same order with labels and line breaks. Unrelated history uses a different eligible decision in the labeled format. The no-memory arm omits history. We selected the relevant and unrelated records in advance to separate the effect of representation from automatic ranking.

There were 20 fresh repairs and three attempts per condition, for 300 distinct requests. Twelve came from separate GitHub issues and eight from bug descriptions in the PRs themselves. For a PR-only report the cutoff is the time the PR opened. The [manifest](formats.json) records the reports, commit IDs, visible source ranges, modules and prior choices. We selected cases with knowledge of the reference patches. Some priors describe adjacent behavior. The results cover single-file repairs on one public project, where prior training exposure is possible. The model could see neither the target patch nor the hidden tests. It had no tools or opportunity to retry after test feedback.

We used GPT-5.4 mini (`gpt-5.4-mini-2026-03-17`, low reasoning effort) with the same 1,536-token output limit across conditions. The runner shuffles assignments deterministically and checks the full request plan before sending. The model must emit edits within the specified ranges. Malformed and incomplete answers count as unsuccessful.

### Calibration and grading

Four separate no-memory calibration tasks yielded 9/12 successes. We added two harder tasks, retained all the initial answers and finished at 12/18 (66.7%). The comparison tasks had already been selected. Calibration is separate from the reported comparison and is not a random estimate of its difficulty.

We reproduced 112 failing checks and 3,214 passing checks across the 20 pre-fix checkouts. The maintainer changes passed all 3,326 active checks. Another 47 were skipped. We counted a repair as successful only if it matched the reference on the selected modules under both Python hash seeds, 0 and 2. A patch that fixed the original failure but broke an existing check counts as a regression and fails the task. Repeated identical patches for a task share a grade. There were 186 distinct runnable patches. Each ran in fresh copies of the historical source.

The paired estimates resample 20 task-level differences 10,000 times with seed 936. Three repeats help measure response variation. They do not turn the experiment into 60 independent problems. Some tasks share a prior and a subsystem. The intervals are descriptive for this sample.

## Reproduce

Use the [Click setup](README.md#reproduce) and the [original study snapshot](STUDY.md#reproduce). Only the checkout, Python setup and snapshot are needed from those instructions. Keep local snapshots, responses and generated code out of version control. Choose a separate answer path for each subset. Use `calibration` with `--calibration` for the pilot or `cases` with `--formats` for the comparison.

```sh
replay=evals/ingest/replay
python="$run/venv/bin/python"
subset=cases
flag=--formats
answers="$run/$subset.jsonl"
grades="$run/$subset-grades.json"
format_study() {
  node_modules/.bin/vite-node --script "$replay/formats.mjs" "$run/click" "$run/snapshot.json" "$subset" "$@"
}
"$python" -B "$replay/grade.py" "$run/click" "$flag" --controls
format_study --preview
```

The following generation command would exceed the remaining reservation budget for the full comparison. Only generation and resuming interrupted generation use the OpenAI API. They require the fingerprint printed by the preview and the [shared spending guard](../coding/OPENAI.md#shared-spending-limit). Skip generation to audit saved answers. Use `--resume` instead of `--openai` only for a matching partial run.

The paid command is `format_study --openai "$answers" "$FINGERPRINT"`. To audit an existing batch offline, set `answers` to the saved file and run these commands.

```sh
format_study --audit "$answers"
"$python" -B "$replay/grade.py" "$run/click" "$answers" "$flag"
```

Inspect the generated diffs before executing any of them. Set `REVIEWED_SHA256` to the reviewed batch digest. Grade only in a disposable network-restricted environment without credentials.

```sh
"$python" -B "$replay/grade.py" "$run/click" "$answers" "$flag" --reviewed-sha256 "$REVIEWED_SHA256" > "$grades"
format_study --report "$answers" "$grades"
```

### Frozen run identifiers

| Batch                  | Request plan SHA-256                                               | Reviewed answers SHA-256                                           |
| ---------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------ |
| Six-task calibration   | `4867629eea16b28a5f6c9bc4e0335bd3e987d61d2c2854977d8e289094ccbcaf` | `3d22ceb716759ac5fd915b023be831414db3142a5add9555c3ccfa7131f94756` |
| Twenty-task comparison | `3b66061cf4e183184fa816cb4635616c21f22b095a0dcb384f88d2d7cd20a0d1` | `8b7bee33af3ccd2790a1bb332c3c9a06806ff3c05d64be8836358f0f1ef35bf4` |

The plan fingerprint covers task definitions, attempt IDs and request body hashes. The offline audit separately checks the assigned Notion page IDs. New model responses can produce different answer digests.
