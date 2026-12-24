# Do earlier Click decisions help when a fix must preserve existing behavior?

December 24, 2026 · 39 approved decisions · 20 fresh reports · 11 reproducible tasks · 99 hosted attempts and 99 separate Codex attempts

**GPT-5.4 mini repaired the same number of bugs with selected and unrelated notes in both samples.** On the six targeted issues, the selected notes coincided with three fewer regressions than no memory. All three came from the same issue. This study does not establish an accuracy gain or a reliable reduction in regressions. We left production retrieval unchanged.

## Hosted results

A clean repair fixed every initial failure and matched the maintainer outcome on every selected check under both hash seeds. A regression means at least one previously passing check failed. Invalid or incomplete responses count as failures. Times sum request durations across concurrent workers, excluding review, retrieval and grading.

| Sample   | Memory            | Clean repairs | Regressed | Invalid or incomplete | Generation seconds | Input tokens | Output tokens |
| -------- | ----------------- | ------------- | --------- | --------------------- | ------------------ | ------------ | ------------- |
| Ordinary | None              | 7/15          | 3         | 4                     | 49.2               | 13,902       | 8,491         |
| Ordinary | Unrelated         | 10/15         | 3         | 1                     | 48.7               | 14,409       | 9,109         |
| Ordinary | Top result        | 10/15         | 3         | 1                     | 52.2               | 14,472       | 9,647         |
| Targeted | None              | 11/18         | 3         | 0                     | 62.7               | 14,466       | 11,205        |
| Targeted | Unrelated         | 10/18         | 2         | 0                     | 63.4               | 15,126       | 11,374        |
| Targeted | Chosen constraint | 10/18         | 0         | 1                     | 65.9               | 15,084       | 12,359        |

**Ordinary sample.** We chose these reports before scoring the memories. Automatic retrieval beat no memory by three attempts, exactly the difference in invalid responses. It tied the unrelated control. Against no memory the top result won on three issues, tied on one and lost on one. The difference was +20 percentage points (paired 95% bootstrap interval −6.7 to +46.7). Against unrelated notes the difference was zero (−20 to +20).

**Targeted sample.** We supplied the highest-voted constraint. It tied no memory on five issues and lost one attempt on [#1548](https://github.com/pallets/click/issues/1548), a difference of −5.6 points (−16.7 to 0). Selected and unrelated notes had identical clean-repair counts on each issue. All three unaided regressions came from [#1849](https://github.com/pallets/click/issues/1849). With its [width rule](https://github.com/pallets/click/pull/1008), none of the three patches broke a passing check, but all three still failed to fix the bug. Excluding that issue removes the regression difference entirely.

The baseline was 18/33 (54.5%). Two issues, [#2012](https://github.com/pallets/click/issues/2012) and #1849, contributed ten of the fourteen attempts with regressions across all three arms. One hosted response was incomplete and six more had invalid edits. No tests timed out. The intervals resample whole issues 10,000 times with seed 936. Five and six issues per group leave substantial uncertainty. Repeated attempts share requirements and tests.

## Historical coverage

- We retrieved 23 accepted ClickSandbox decisions. We curated 16 more from pre-April 2020 merge commits. Each [new record](expanded-selection.json) has a PR, commit, date, line range and literal excerpt verified in the source and first-parent diff. After human approval we read all 39 accepted rows back through the Notion connector and Lore's memory service. No existing synopsis changed.
- Of 35 candidate reports with one changed Python source file and test changes in the earlier metadata inventory, 25 had a matching merged closing PR on GitHub. We excluded #1530, #1739 and #1925 for direct implementation guidance and #1590 and #2017 for platform or process-specific behavior. The remaining reports opened between April 2020 and December 2021. We used paraphrases of public issue text, excluding proposed patches. This is a curated sample from one project. The historical topics were chosen with knowledge of the issue titles. It cannot estimate coverage across arbitrary repositories.
- Three separate AI reviewers saw shuffled report and note combinations without fixes, tests or scores. Each considered all 406 eligible pairs. Eligibility required both a merge before the issue opened and ancestry in its pre-fix checkout. Two or more votes identifying a concrete additional behavior to preserve qualified a note. Reviewers selected at least one for **18/20 reports**, including 5/6 reserved for ordinary sampling. Only the 16 additions contributed qualifying notes. The judgments may share model bias and include behavior already obvious from the source.
- We applied Lore's [query planning and ranking](vault.mjs) to the captured inventory. We retained its original ordering when approval changed edit timestamps. A qualifying note appeared somewhere in search for **16/20** reports and ranked first for **10/20**. These are measurements on a fixed snapshot. They exclude live search latency. The previous [ten-issue study](PROSPECTIVE.md) used different issues, so its 3/10 coverage is not a matched baseline.
- The [frozen selection](expanded-selection.json) precedes inspection of target diffs. We sorted by SHA-256 of `click-coverage-v1-<issue>` and reserved the first six reports independent of ratings. From the remainder we took the first six reproducible cases with qualifying notes. More votes win, then the smaller PR number. Control notes received no positive votes, differed from the selected note and were nominated as unrelated most often, with the same PR tie-breaker.
- Two issues already passed (#2149 and #1831). The tests for #1821 expected disabling codes when enabling styles, #1568 contradicted the reporter on argument forwarding, and #1749 required an unspecified sentence without the requested option name. After exclusions, five ordinary and six targeted issues remained. The [manifest](expanded.json) records the exclusions, exact source regions and rankings. Target diffs informed the editable regions after selection. We gave the same regions to every condition and withheld fixes, tests and feedback. Public training exposure is possible.

## Per-issue outcomes

Each triplet is **none / unrelated / selected** out of three. Regressions refer to GPT-5.4 mini. The ordinary sample used the top ranked result. The targeted sample used the voted constraint, testing what happens when the selected note is supplied directly.

| Sample   | Report                                                | Fix                                                 | Selected PR                                         | Unrelated PR                                        | GPT-5.4 mini repairs | Regressions | Codex repairs |
| -------- | ----------------------------------------------------- | --------------------------------------------------- | --------------------------------------------------- | --------------------------------------------------- | -------------------- | ----------- | ------------- |
| Ordinary | [#1732](https://github.com/pallets/click/issues/1732) | [#1755](https://github.com/pallets/click/pull/1755) | [#996](https://github.com/pallets/click/pull/996)   | [#1470](https://github.com/pallets/click/pull/1470) | 2 / 3 / 3            | 0 / 0 / 0   | 3 / 3 / 3     |
| Ordinary | [#1538](https://github.com/pallets/click/issues/1538) | [#1617](https://github.com/pallets/click/pull/1617) | [#1301](https://github.com/pallets/click/pull/1301) | [#681](https://github.com/pallets/click/pull/681)   | 0 / 1 / 2            | 1 / 1 / 1   | 3 / 3 / 3     |
| Ordinary | [#2012](https://github.com/pallets/click/issues/2012) | [#3363](https://github.com/pallets/click/pull/3363) | [#379](https://github.com/pallets/click/pull/379)   | [#1470](https://github.com/pallets/click/pull/1470) | 0 / 0 / 0            | 2 / 2 / 2   | 0 / 0 / 0     |
| Ordinary | [#2131](https://github.com/pallets/click/issues/2131) | [#2203](https://github.com/pallets/click/pull/2203) | [#787](https://github.com/pallets/click/pull/787)   | [#1470](https://github.com/pallets/click/pull/1470) | 3 / 3 / 2            | 0 / 0 / 0   | 3 / 3 / 3     |
| Ordinary | [#1692](https://github.com/pallets/click/issues/1692) | [#1693](https://github.com/pallets/click/pull/1693) | [#1318](https://github.com/pallets/click/pull/1318) | [#1470](https://github.com/pallets/click/pull/1470) | 2 / 3 / 3            | 0 / 0 / 0   | 3 / 3 / 3     |
| Targeted | [#1548](https://github.com/pallets/click/issues/1548) | [#1549](https://github.com/pallets/click/pull/1549) | [#252](https://github.com/pallets/click/pull/252)   | [#787](https://github.com/pallets/click/pull/787)   | 2 / 1 / 1            | 0 / 1 / 0   | 3 / 3 / 3     |
| Targeted | [#1708](https://github.com/pallets/click/issues/1708) | [#1709](https://github.com/pallets/click/pull/1709) | [#681](https://github.com/pallets/click/pull/681)   | [#809](https://github.com/pallets/click/pull/809)   | 0 / 0 / 0            | 0 / 0 / 0   | 3 / 3 / 3     |
| Targeted | [#1605](https://github.com/pallets/click/issues/1605) | [#1606](https://github.com/pallets/click/pull/1606) | [#874](https://github.com/pallets/click/pull/874)   | [#809](https://github.com/pallets/click/pull/809)   | 3 / 3 / 3            | 0 / 0 / 0   | 3 / 3 / 3     |
| Targeted | [#1849](https://github.com/pallets/click/issues/1849) | [#1850](https://github.com/pallets/click/pull/1850) | [#1008](https://github.com/pallets/click/pull/1008) | [#681](https://github.com/pallets/click/pull/681)   | 0 / 0 / 0            | 3 / 1 / 0   | 1 / 1 / 3     |
| Targeted | [#2001](https://github.com/pallets/click/issues/2001) | [#2004](https://github.com/pallets/click/pull/2004) | [#874](https://github.com/pallets/click/pull/874)   | [#809](https://github.com/pallets/click/pull/809)   | 3 / 3 / 3            | 0 / 0 / 0   | 3 / 3 / 3     |
| Targeted | [#1978](https://github.com/pallets/click/issues/1978) | [#1990](https://github.com/pallets/click/pull/1990) | [#1301](https://github.com/pallets/click/pull/1301) | [#1470](https://github.com/pallets/click/pull/1470) | 3 / 3 / 3            | 0 / 0 / 0   | 3 / 3 / 3     |

### Independent Codex check

While approval was pending, a separate exercise used only public reports, historical source excerpts and the same public drafts. The 27 fresh Codex sessions each received three or four different tasks with opaque IDs. Order and assignment rotated across repeats. No session saw the same problem twice. These trials had no separate API calls. They share context within a packet and differ in model and interface from the hosted experiment. We report them separately.

All three arms passed 12/15 ordinary attempts. On targeted issues Codex passed 16/18 without a note, 16/18 with an unrelated note and 18/18 with the chosen constraint. The entire gain came from #1849. There were no regressions. The 84.8% combined unaided baseline exceeded the target range. About 304 seconds elapsed from packet preparation to the last response, including orchestration. Per-attempt latency and provider token counts were unavailable. The offline report includes serialized input and output bytes.

### Did the notes protect the stated behavior?

We added [six diagnostic checks](expanded_probes.py) after generation. They cover list defaults in help, Bash completion of a second value, boolean and repeatable option precedence, explicit short help and width handling, and both spellings of required paired flags. Each passed on both the unaided original checkout and the maintainer fix. **Every runnable targeted answer passed its historical check** (53/53 hosted and 54/54 Codex). One incomplete hosted answer could not run. These diagnostics were kept out of the primary grade. They suggest that even notes judged applicable often described behavior that a plausible repair was unlikely to break.

For a stronger test, require two plausible repairs with different compatibility outcomes before generation. Verify that a hidden historical check distinguishes them and that the report alone leaves the choice open. Preserve an ordinary sample to estimate how frequently these cases occur.

## Budget reconciliation

The earlier [format comparison](FORMATS.md) reserved $9 for 300 distinct requests. We verified the reviewed answer SHA-256, matching checkpoint and grade digest, 300 unique assignments, model prompts and token bounds. Its 235,983 input and 156,930 output tokens cost an estimated $0.8832 at [standard uncached rates](https://developers.openai.com/api/docs/models/gpt-5.4-mini). Rounding each request up to one cent retained $3 and released $6 once with permission. The original ledger, settled ledger and receipt are archived locally under `evals/results/click-formats-reconciliation/`. Other reservations, including uncertain requests, stayed intact.

This run used 87,459 input and 62,185 output tokens, approximately **$0.3454** before credits. All 99 requests have usage data and retained their full three-cent reservations. The combined guard went from $19.73 to $13.73 after reconciliation and then to **$16.70 of $20** including setup. The $3.30 remaining is a conservative allowance. Neither the guard nor the estimates are a provider invoice.

## Reproduce and audit

Use the [Click checkout and Python environment](README.md#reproduce). The hosted pilot scored 5/12 on four unaided tasks. Those exact 12 responses were retained once in the full 99. The pinned model was `gpt-5.4-mini-2026-03-17` with low reasoning effort, a 1,536-token output limit, no tools, no storage and at most 6,155 input bytes. The grader reproduced 26 failures and 1,094 passing checks on base revisions. All 1,120 passed on maintainer revisions. We inspected patches before running them in disposable directories with restricted networking and a stripped environment. Duplicate code for the same issue shares a grade.

| Artifact                | SHA-256                                                            |
| ----------------------- | ------------------------------------------------------------------ |
| Selection               | `b2dde5f44e24bd8a17d28e289ea712fc35859bc07d8b2f3ffff34f94b84e46a6` |
| Manifest                | `eceeec07e5cb06b806af42ee458d7fcba68512e71c11f97e564bd032904c0162` |
| Hosted request plan     | `789fb2572598ad714bbc38382166b2a7494c5626b36b01c3bc756ce3550cb3fe` |
| Reviewed hosted answers | `38dcbb2c4a92c8b35cda79802d0b5a36589994e0ea7a7ee9541c5e1ebf9e0d38` |
| Reviewed Codex answers  | `0c1eeca0fa01c3b58dd354ee3ce179d152ec9c3fa7d10b04ef4f094dd095efdd` |

We repeated grading offline for both sets of 99 attempts and both sets of supplemental checks. All four outputs matched byte for byte. The following commands use local, ignored snapshots and results. They make no model calls.

```sh
b=evals/ingest/replay
f=evals/results/click-expanded
python="$run/venv/bin/python"
hosted() {
  node_modules/.bin/vite-node --script "$b/expanded.mjs" "$run/click" "$f-snapshot.json" "$@"
}
hosted --preview
hosted --audit "$f-hosted.jsonl"
hosted --report "$f-hosted.jsonl" "$f-hosted-grades.json"
"$python" -B "$b/expanded.py" "$run/click" "$f-packets" --grades "$f-grades.json"
"$python" -B "$b/grade.py" "$run/click" --expanded --controls
"$python" -B "$b/grade.py" "$run/click" --expanded --controls --diagnostics
"$python" -B "$b/grade.py" "$run/click" "$f-hosted.jsonl" --expanded
```

The last command prints diffs without running generated code. Review the exact batch, then add `--reviewed-sha256 "$REVIEWED_SHA256"` in a restricted, credential-free environment to score it. Add `--diagnostics` to run only the supplemental checks. Use `$f.jsonl` for Codex answers. A fresh hosted run requires a new output path and the preview fingerprint. Run `--pilot` before `--finish`. Only use `--resume-pilot` or `--resume` on matching interrupted runs.
