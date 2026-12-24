# Does selective memory help on new Click issues?

December 24, 2026 · GPT-5.4 mini · 10 fresh issue reports · 60 scored responses

**The prospective test found no gain from filtering Lore’s top result.** Selective use produced 10 clean repairs, one fewer than no memory, with the same number of regressions. It tied always showing the note on clean repairs and had one more regression. The rule changed what the model would see on only two issues compared with no memory. Keep the current retrieval behavior unchanged.

## Outcomes

A clean repair fixed every originally failing check and matched all selected maintainer test outcomes under both Python hash seeds. A regression is an attempt that broke at least one previously passing check. Scores are attempts out of 30 per policy.

| Policy               | Notes shown | Clean repairs | Issues solved at least once | Regressions | Invalid attempts | Generation seconds | Input tokens | Output tokens |
| -------------------- | ----------: | ------------: | --------------------------: | ----------: | ---------------: | -----------------: | -----------: | ------------: |
| No memory            |        0/10 | 11/30 (36.7%) |                        6/10 |           2 |                8 |              145.5 |       31,572 |        23,208 |
| Always show top note |       10/10 | 10/30 (33.3%) |                        4/10 |           1 |                8 |              149.4 |       32,502 |        24,359 |
| Show selectively     |        2/10 | 10/30 (33.3%) |                        5/10 |           2 |                9 |              140.7 |       31,734 |        22,349 |

Only the no-memory and always-show rows required generation. The selective row reuses the three attempts from whichever condition was chosen before coding. Times sum individual request durations across concurrent workers. They exclude retrieval, judging and grading. The selective row adds no API usage.

The unaided pass rate of 36.7% fell below the 40–70% target. Fourteen responses were incomplete, seven per generated condition. Two more were invalid. All six attempts for #2295 were incomplete. These count as failures. The retry for #3384 was also incomplete and scored as a failure. No completed grade timed out or failed collection.

- **Two notes shown.** With the note there were 0/6 clean repairs and one regression. Without the note there was 1/6 and one regression. Seven of those twelve responses were invalid. Both decisions were unanimous.
- **Eight notes withheld.** Both conditions produced 10/24 clean repairs. The attempts without notes broke one previously passing check. The attempts with notes had no regressions. Reviewers unanimously withheld the notes.
- **Uncertainty.** Selective use versus no memory lost on one task and tied on nine. The difference was −3.3 percentage points (approximate paired 95% interval −10.0 to 0.0). Versus always showing the note it won twice, tied six times and lost twice, a difference of 0.0 points (−13.3 to +13.3). The intervals resample the ten task differences 10,000 times with seed 936. Six tasks share the same earlier decision, so the sample provides limited independent evidence. Of 45 ways to show two notes, 37 matched or exceeded the rule on both clean repairs and regressions.

## What Lore retrieved

The final two columns show counts **without → with** the listed note. Each side has three attempts. The terms are the query fragments found in the top memory’s title, synopsis or keywords.

| GitHub issue                                                                       | Fix                                                 | Earlier PR                                          | Matched terms            | Show | Clean repairs | Regressions |
| ---------------------------------------------------------------------------------- | --------------------------------------------------- | --------------------------------------------------- | ------------------------ | ---- | ------------: | ----------: |
| [#3502](https://github.com/pallets/click/issues/3502) · Fish completion            | [#3508](https://github.com/pallets/click/pull/3508) | [#1622](https://github.com/pallets/click/pull/1622) | completion, descriptions | No   |         0 → 0 |       0 → 0 |
| [#3384](https://github.com/pallets/click/issues/3384) · File descriptor isolation  | [#3391](https://github.com/pallets/click/pull/3391) | [#2523](https://github.com/pallets/click/pull/2523) | test, clirunner, capture | Yes  |         0 → 0 |       1 → 0 |
| [#2705](https://github.com/pallets/click/issues/2705) · Windows color              | [#2729](https://github.com/pallets/click/pull/2729) | [#1834](https://github.com/pallets/click/pull/1834) | clirunner                | Yes  |         1 → 0 |       0 → 1 |
| [#2447](https://github.com/pallets/click/issues/2447) · Context manager exceptions | [#3058](https://github.com/pallets/click/pull/3058) | [#557](https://github.com/pallets/click/pull/557)   | command, able            | No   |         0 → 0 |       0 → 0 |
| [#2416](https://github.com/pallets/click/issues/2416) · Bare group decorator       | [#2417](https://github.com/pallets/click/pull/2417) | [#557](https://github.com/pallets/click/pull/557)   | command                  | No   |         2 → 3 |       0 → 0 |
| [#2396](https://github.com/pallets/click/issues/2396) · Duplicate option warnings  | [#2397](https://github.com/pallets/click/pull/2397) | [#557](https://github.com/pallets/click/pull/557)   | command, option          | No   |         2 → 1 |       0 → 0 |
| [#2379](https://github.com/pallets/click/issues/2379) · Chained abort causes       | [#2380](https://github.com/pallets/click/pull/2380) | [#1146](https://github.com/pallets/click/pull/1146) | caller                   | No   |         1 → 0 |       0 → 0 |
| [#2368](https://github.com/pallets/click/issues/2368) · Empty help paragraphs      | [#2369](https://github.com/pallets/click/pull/2369) | [#557](https://github.com/pallets/click/pull/557)   | command                  | No   |         2 → 3 |       1 → 0 |
| [#2295](https://github.com/pallets/click/issues/2295) · Repeated boolean flags     | [#2550](https://github.com/pallets/click/pull/2550) | [#557](https://github.com/pallets/click/pull/557)   | option                   | No   |         0 → 0 |       0 → 0 |
| [#2294](https://github.com/pallets/click/issues/2294) · Reusable decorator class   | [#2312](https://github.com/pallets/click/pull/2312) | [#557](https://github.com/pallets/click/pull/557)   | command, only, option    | No   |         3 → 3 |       0 → 0 |

### Why the result is fragile

- **The same help hint kept winning.** [#557](https://github.com/pallets/click/pull/557) says to suggest help only when the command has a help option. It ranked first six times, even for exception handling and decorator reuse. In #2447 the substring `able` matched “unavailable.” All six were withheld. Removing them leaves 12 attempts per policy. No memory passed two, selective use passed one and always showing passed zero. Each had one regression. The ranking often surfaced a weak match. This does not establish that the vault contained a better one.
- **One simulated Windows case explains the clean-repair gap.** For #2705 we exercised Click’s Windows ANSI path with Colorama 0.4.6 inside a macOS pytest process. The [fixture](windows_color.py) loads the historical Windows wrapper with the console lookup stubbed. This is a simulation without a native Windows console. The same upstream color test failed on the base and passed with the fix under both seeds. One unaided patch preserved the normal color override and added the compatibility override. The one runnable memory patch replaced the normal override and removed a stream helper import, breaking another test. Excluding this task leaves all three policies at 10/27.
- **The other accepted note only partially covered the repair.** #3384’s retrieval described stream separation and interleaving. Its upstream tests also require an opt-in file descriptor capture API that the report does not specify. All six answers failed, including three incomplete answers. The source and testing limits make this a weak test of the memory itself.

## Did the vault have a useful earlier decision?

**Reviewers found an applicable note for three of ten issues. Lore ranked one first for two of those three.** On seven issues, no eligible summary described a specific constraint the fix should preserve beyond what the report already said. Changing the ranking alone could have covered just one additional issue under this rubric.

After grading, three fresh AI reviewers independently assessed the 106 other eligible pairs of reports and notes. Each saw only a shuffled set of anonymized reports and public summaries. We used the same two-of-three [decision rule](USEFULNESS.md#decision-rule) and kept the ten original top-note judgments frozen. The two panels together assessed all 116 eligible pairs from the 23 approved Click decisions. Eligibility required a decision in the pre-fix history dated before the issue opened.

| Issue | Eligible notes | Applicable top note | Other applicable notes and search rank                                                                                |
| ----- | -------------: | ------------------- | --------------------------------------------------------------------------------------------------------------------- |
| #3502 |             23 | None                | None                                                                                                                  |
| #3384 |             20 | #2523               | [#1834](https://github.com/pallets/click/pull/1834) second, [#2934](https://github.com/pallets/click/pull/2934) third |
| #2705 |             10 | #1834               | [#1146](https://github.com/pallets/click/pull/1146) did not appear in search                                          |
| #2447 |              9 | None                | None                                                                                                                  |
| #2416 |              9 | None                | None                                                                                                                  |
| #2396 |              9 | None                | None                                                                                                                  |
| #2379 |              9 | None                | None                                                                                                                  |
| #2368 |              9 | None                | [#1872](https://github.com/pallets/click/pull/1872) third                                                             |
| #2295 |              9 | None                | None                                                                                                                  |
| #2294 |              9 | None                | None                                                                                                                  |

For #2368, the report asked to remove blank help text. All three reviewers flagged #1872 because the formatter owns the final newline for visible text. This was the only one of the six issues where #557 won and reviewers found a better candidate. The other five had no qualifying alternative.

These are AI judgments of applicability, subject to shared reviewer bias. We did not generate patches using the alternatives or change the prospective scores. The local `evals/results/click-prospective-coverage.json` records ranks, votes and rationales. The additional ratings digest is `9425cddcdd03406dc305a25bd70e0ae5b28f22a9946c44b7ad69ae8e4b417ac2`.

For the next study, identify issues with a concrete earlier constraint before inspecting fixes, keep a separate sample of ordinary issues to measure coverage, and check response completeness in a pilot before scaling up.

## How the study was run

1. **Screen reports.** We searched closed, completed [Click issues](https://github.com/pallets/click/issues) and assembled 26 candidate reports with historical commits and tests. This was a curated sample. We used issue text, closing links, commit metadata and changed filenames for screening. Some reports contained proposed solutions. We removed those suggestions from the task paraphrases. We excluded prior benchmark targets and known duplicate fixes.
2. **Read Notion.** One project-scoped query returned all 23 accepted public decisions, with no additional page. We verified the stored fields and commit references, then ran Lore’s facet queries as case-insensitive substring matches over this local inventory in the captured order. Lore’s result merger ranked only earlier decisions present in each pre-fix history. We made no changes to the approved rows. This tests automatic ranking on a real inventory snapshot. It does not measure live Notion search latency.
3. **Freeze decisions.** Three AI reviewers in separate sessions saw opaque report and note pairs in different orders. They could not see the fixes, tests, scores or each other’s judgments. We used the [existing rule](USEFULNESS.md#decision-rule) unchanged. At least two reviewers had to name a specific constraint left open by the report. We recorded the [26 reports, 23 matches and 69 judgments](prospective-ratings.json) in a hashed file and logged its digest in Notion before inspecting target diffs or running the historical tests.
4. **Verify eligibility.** We took the first ten eligible reports in descending issue order. #2746, #2168 and #1971 had no match. #3740 overlapped the earlier pager investigation and included a literal fix. #3125 and #2745 had test requirements at odds with the frozen descriptions. The race on #2993 did not reproduce and the unfixed #2674 timed out. The remaining eight matches were reserves. The [manifest](prospective.json) records the exact pre-fix lines, test modules and exclusions. We used target diffs to locate editable regions after freezing the votes. The model received only the report, pre-fix excerpts and its assigned public synopsis where applicable.
5. **Lock and generate.** All 28 failing checks and 498 passing checks across the historical checkouts passed with the maintainer files. One check was skipped. Before generating, we logged the eligible issues, exclusions, Windows simulation, capture API mismatch and repeated note in Notion. The [runner](prospective.mjs) checked the request fingerprint and shuffled the assignments deterministically. Each used `gpt-5.4-mini-2026-03-17`, low reasoning effort, a 1,536-token output limit and no tools or feedback. The largest prompt was 7,022 bytes. Public training exposure cannot be ruled out.
6. **Review and grade.** We inspected the generated diffs before running the 35 distinct runnable patches in disposable network-restricted checkouts with credentials removed. Repeated identical patches for a task share a grade. The [grader](grade.py) compares the upstream test modules under hash seeds 0 and 2. During grading, a faulty candidate let the deliberate KeyboardInterrupt in #2379 escape pytest. A [scoped hook](abort_check.py) counts only that exact synthetic interrupt as a failed test and preserves genuine interrupts. The same batch was graded again and both outputs matched byte for byte.

## Spending and audit

The 60 saved responses used 64,074 input and 47,567 output tokens, about **$0.262** before credits at [standard uncached rates](https://developers.openai.com/api/docs/models/gpt-5.4-mini). The initial #3384 attempt 2 with memory returned usage the runner rejected. Its usage was not saved. We retained its reservation and retried only that assignment. The guard reserved $1.83 across 61 requests. The combined [shared reservation](../coding/OPENAI.md#shared-spending-limit) is $19.73 of $20 including setup, leaving $0.27. Reservations are conservative allowances. The cost estimate excludes the rejected response and is not an invoice.

| Frozen input                 | SHA-256                                                            |
| ---------------------------- | ------------------------------------------------------------------ |
| Reports, retrieval and votes | `27c3fe12d7d8c75aff321c749a816f9ec9d97c511cbb2c0861ec57e2e68c73f9` |
| Request plan                 | `f4677afa6e82ec4a24b8b35120c231ad481eef6c1cf56a17d4ff9b85969780e4` |
| Reviewed answers             | `7fb6e9d10f044298b7e4c0d96f3b9b43da88a5e60f7fd888e0c76f2d53824cc1` |

### Reproduce offline

Use the [Click checkout and Python setup](README.md#reproduce) with pytest 8.4.2 and pip’s bundled Colorama 0.4.6. Keep the private snapshot, answers and grades in the ignored results directory. The snapshot preserves the order returned by the connector. The plan verifies the eligible ancestry, ranked results, rating digest and issue assignments.

```sh
b=evals/ingest/replay
f=evals/results/click-prospective
python="$run/venv/bin/python"
study() {
  node_modules/.bin/vite-node --script "$b/prospective.mjs" "$run/click" "$f-snapshot.json" "$@"
}
study --preview
study --audit "$f.jsonl"
"$python" -B "$b/grade.py" "$run/click" --prospective --controls
"$python" -B "$b/grade.py" "$run/click" "$f.jsonl" --prospective
study --report "$f.jsonl" "$f-grades.json"
```

The command without a review digest displays patches without running them. After inspecting all patches, regrade only inside a disposable, network-restricted environment with no credentials. Use the digest for the reviewed file.

```sh
"$python" -B "$b/grade.py" "$run/click" "$f.jsonl" --prospective \
  --reviewed-sha256 "$REVIEWED_SHA256" > "$run/regraded.json"
study --report "$f.jsonl" "$run/regraded.json"
```

New generation requires the preview fingerprint and a fresh output path. The remaining shared allowance cannot fund another batch. The replay above makes no model requests.
