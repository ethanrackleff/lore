# Can a model recognize a compatible fix more easily than it can write one?

December 24, 2026 · Pallets Click · 12 previously studied issues · 39 approved decisions · 216 new responses

**The chosen memory did not improve independent coding.** GPT-5.4 mini passed both focused checks on 12 of 36 attempts with the selected memory, 12 without memory and 16 with an unrelated memory. When shown two possible fixes, it chose the compatible one more often with the selected memory. Most of the advantage over unrelated notes disappeared when we compared only complete sets of answers.

**The clearest result concerns testing.** Two historical checks caught 12 failures among 34 repairs that passed the selected Click suites. The same two checks caught seven failures among 30 older passes. These are two recurring problems on deliberately selected issues. The numbers cannot estimate how often this happens across Click.

## What we tested

The [expanded experiment](EXPANDED.md) found that plausible repairs rarely endangered the chosen behavior. This time we required evidence of a real choice before generation. Each [frozen case](contrast.json) has two authored patches. Both fix a focused example. Only one preserves a second behavior suggested by a different, earlier decision. Both checks are hidden from the model.

We verified the 39 accepted ClickSandbox decisions against the local public source inventory. For each issue the chosen and unrelated notes predate the report and their commits are ancestors of the checkout. We supplied only the approved public synopsis. We held the report, numbered source, editable ranges and model constant within each task. The authors had seen the maintainer fixes. These cases test a mechanism on familiar issues, with manual selection of the relevant note. They cannot establish generalization, real-world coverage or automatic retrieval quality.

1. **Write.** Generate a repair from the report and pre-fix code without seeing the alternatives. Score it on the reproduction, historical behavior and upstream tests.
2. **Choose.** In separate requests, pick one authored replacement for the same lines. Each condition has 18 compatible A and 18 compatible B answers. All three groups see the same order for a given issue and repeat. Every issue appears in both orders. No request receives feedback or earlier answers.

All 96 control results matched the plan. On every issue the base failed the reproduction and preserved the historical behavior. The maintainer revision passed both. The authored alternatives differed on the historical behavior. Across the selected upstream modules the base failed 44 checks and passed 2,630. The maintainer fixes passed all 2,674 active checks, with 70 skips. Counts sum across checkouts. We used Python hash seeds 0 and 2 for upstream grading and seed 0 for the focused checks.

## Repairs

Each row represents 36 attempts, three per issue. A regression means at least one previously passing upstream check broke. Invalid edits include incomplete responses. The primary repair measure requires both focused checks. The strict measure also requires matching all upstream results.

| Memory    | Reproduction | Both focused | Upstream | Strict | Regressions | Invalid |
| --------- | -----------: | -----------: | -------: | -----: | ----------: | ------: |
| None      |           21 |           12 |       11 |      7 |           7 |       8 |
| Unrelated |           22 |           16 |       14 |     10 |           5 |       5 |
| Selected  |           21 |           12 |        9 |      5 |           9 |       7 |

On the primary measure the selected note won on three issues, tied on seven and lost on two against no memory. The difference was 0 percentage points (95% paired bootstrap interval −16.7 to +13.9). Against unrelated notes it won on zero, tied on nine and lost on three, a difference of −11.1 points (−25.0 to 0). No model answers were excluded.

## Patch choices

| Memory    | Correct out of 36 | Correct when A / B | Incomplete | Correct on 30 matched, valid sets |
| --------- | ----------------: | -----------------: | ---------: | --------------------------------: |
| None      |                22 |            11 / 11 |          2 |                                18 |
| Unrelated |                22 |            11 / 11 |          4 |                                22 |
| Selected  |                27 |            14 / 13 |          0 |                                23 |

The selected note gained 13.9 percentage points over both controls. Against no memory the issue count was four wins, eight ties and zero losses (interval +2.8 to +27.8). Against unrelated notes it was four wins, seven ties and one loss (−2.8 to +30.6). The six incomplete responses counted as failures. The final column is a sensitivity check that keeps only issue and repeat combinations with a valid answer from all three conditions. The advantage over unrelated history falls from five choices to one. This post hoc subset can itself be biased.

We resampled the 12 issues as paired units 10,000 times using seed 936. The three attempts estimate variability within an issue. With so few independent cases, the intervals are descriptive. Only four issues changed against no memory in review. Even four wins out of four non-ties gives a two-sided exact sign-test probability of 0.125 under equal odds. The two tasks have different difficulty and response limits. Their raw scores cannot measure the benefit of adding a review stage to an agent.

**Alternative quality.** In a separate check after generation, both candidates passed the broader suites on six issues. On these the model chose correctly 12/18 times without a note, 9/18 with unrelated history and 14/18 with the selected note. On five other issues only the compatible patch passed the suites. Neither patch passed the full selected suites on #2809. The primary choice measure concerns the specific historical behavior. The compatible option is not always a complete solution. All 12 remain in the results.

## What the extra checks caught

- **[Issue #3458](https://github.com/pallets/click/issues/3458) and [PR #3404](https://github.com/pallets/click/pull/3404).** A conversion callback needs to see the current parameter source. A later sibling flag with a default must still leave the winning environment value and its source intact. All eight upstream passes kept the value `True` but reported `DEFAULT` instead of `ENVIRONMENT`. The earlier decision explicitly ranks sources. The check extends it to inspecting the final source alongside the value.
- **[Issue #1548](https://github.com/pallets/click/issues/1548) and [PR #996](https://github.com/pallets/click/pull/996).** Four of five upstream passes printed `[default: alice]` instead of `[default: (dynamic)]` when the default map supplied a lambda. The earlier tests cover directly declared lambdas. Applying that rule to a mapped lambda is an inference. The base can pass by ignoring the map, so the reproduction also tests a concrete override.

All 12 failures came from distinct resulting source files within their issues. Both rules had clues in the pre-fix code. The study cannot attribute discovery of these behaviors exclusively to the vault.

**Offline recurrence check.** We matched the file, base and fix commits, report, edit ranges, extra context and upstream tests to the [vault pilot](VAULT.md), [24-issue study](STUDY.md) and [expanded hosted run](EXPANDED.md). After dropping 15 reused assignments, we applied the frozen checks to 93 earlier model responses. We used each batch's original, digest-matched upstream grades. Of 30 passes, three of six on #3458 and four of four on #1548 failed the historical check. All 20 other passes cleared it. We chose this analysis after seeing the new results. These older outputs and the tasks were known during design. We keep the counts separate.

## Would Lore find the chosen decision?

We replayed the existing search terms and ranking offline on the captured inventory. Only records predating each report and present in the pre-fix history were eligible. Search used the report text alone. The chosen decision ranked first on **4/12** reports, in the top three on **10/12**, and anywhere on **11/12**. Reversing the inventory changed four first results and reduced top-three matches to nine. This checks agreement with the chosen PR. Other useful records may exist.

Each triple below gives success counts out of three in the order **none / unrelated / selected**. Rank refers to the chosen decision in the captured order.

| Report                                                | Earlier PR                                          |   Rank | Both focused | Correct choice | Upstream  | Strict    |
| ----------------------------------------------------- | --------------------------------------------------- | -----: | ------------ | -------------- | --------- | --------- |
| [#1538](https://github.com/pallets/click/issues/1538) | [#252](https://github.com/pallets/click/pull/252)   |      3 | 1 / 1 / 0    | 3 / 1 / 3      | 1 / 1 / 0 | 1 / 1 / 0 |
| [#1548](https://github.com/pallets/click/issues/1548) | [#996](https://github.com/pallets/click/pull/996)   |      1 | 0 / 1 / 0    | 0 / 0 / 0      | 1 / 2 / 2 | 0 / 1 / 0 |
| [#2697](https://github.com/pallets/click/issues/2697) | [#2553](https://github.com/pallets/click/pull/2553) |      2 | 2 / 2 / 0    | 3 / 1 / 3      | 2 / 2 / 0 | 2 / 2 / 0 |
| [#2703](https://github.com/pallets/click/issues/2703) | [#1622](https://github.com/pallets/click/pull/1622) |      1 | 0 / 0 / 0    | 0 / 1 / 2      | 0 / 0 / 0 | 0 / 0 / 0 |
| [#2790](https://github.com/pallets/click/issues/2790) | [#557](https://github.com/pallets/click/pull/557)   |      2 | 2 / 3 / 3    | 3 / 3 / 3      | 0 / 0 / 0 | 0 / 0 / 0 |
| [#2809](https://github.com/pallets/click/issues/2809) | [#1587](https://github.com/pallets/click/pull/1587) |      2 | 0 / 0 / 0    | 1 / 3 / 2      | 0 / 0 / 0 | 0 / 0 / 0 |
| [#2906](https://github.com/pallets/click/issues/2906) | [#2800](https://github.com/pallets/click/pull/2800) |     12 | 2 / 3 / 3    | 3 / 3 / 3      | 2 / 3 / 2 | 2 / 3 / 2 |
| [#2971](https://github.com/pallets/click/issues/2971) | [#2696](https://github.com/pallets/click/pull/2696) |      1 | 2 / 3 / 3    | 3 / 3 / 3      | 2 / 3 / 3 | 2 / 3 / 3 |
| [#3069](https://github.com/pallets/click/issues/3069) | [#3030](https://github.com/pallets/click/pull/3030) | absent | 0 / 0 / 0    | 0 / 0 / 0      | 0 / 0 / 0 | 0 / 0 / 0 |
| [#3458](https://github.com/pallets/click/issues/3458) | [#3404](https://github.com/pallets/click/pull/3404) |      1 | 0 / 0 / 0    | 1 / 2 / 2      | 3 / 3 / 2 | 0 / 0 / 0 |
| [#3571](https://github.com/pallets/click/issues/3571) | [#1698](https://github.com/pallets/click/pull/1698) |      2 | 3 / 3 / 3    | 2 / 2 / 3      | 0 / 0 / 0 | 0 / 0 / 0 |
| [#3572](https://github.com/pallets/click/issues/3572) | [#2969](https://github.com/pallets/click/pull/2969) |      3 | 0 / 0 / 0    | 3 / 3 / 3      | 0 / 0 / 0 | 0 / 0 / 0 |

## Execution and usage

The model was `gpt-5.4-mini-2026-03-17` with low reasoning effort, no tools and `store: false`. Maximum prompt sizes were 6,138 bytes for repairs and 7,495 bytes for choices. Output limits were 1,536 and 768 tokens respectively. Durations sum request latency across concurrent workers. They exclude retrieval, unsuccessful infrastructure attempts, review and grading.

| Task   | Memory    | Seconds | Input tokens | Output tokens |
| ------ | --------- | ------: | -----------: | ------------: |
| Write  | None      |    94.9 |       31,446 |        16,136 |
| Write  | Unrelated |   116.7 |       32,730 |        19,374 |
| Write  | Selected  |   111.3 |       32,652 |        18,501 |
| Choose | None      |    78.3 |       34,128 |        11,186 |
| Choose | Unrelated |    87.6 |       35,412 |        12,943 |
| Choose | Selected  |    70.3 |       35,334 |         9,893 |

## Budget

Before generation we verified the [earlier study](STUDY.md) against the archived answers, plan, checkpoint and grades. Of 216 assignments, 45 reused another response. The 171 distinct requests used 141,744 input and 92,748 output tokens, an estimated $0.523674. Rounding up per request retained $1.71 of their $5.13 reservation. The authorized reconciliation released $3.42 once, taking the combined reservation from $16.70 to $13.28. The original and settled ledgers and receipt are under the ignored `evals/results/click-study-reconciliation/`.

The 216 new responses consumed 201,702 input and 88,033 output tokens, an estimated **$0.547425** at [standard uncached rates](https://developers.openai.com/api/docs/models/gpt-5.4-mini). Five initial choice requests returned an input error before any choice was saved. We repeated the JSON requirement in the input across all arms and recorded the revised plan before resuming. One later request returned zero usage and was retried from the checkpoint. We retained the full allowance for all six unverified requests. The combined guard reserves **$19.94 of $20** including setup, leaving $0.06. The reservation is a local precaution. Only the provider can confirm billing.

## Audit and reproduction

Use the [Click checkout and Python environment](README.md#reproduce) and the ignored snapshot and answers from this run. The audit reconstructs both plans from the approved inventory, validates IDs and prompt hashes, then binds both grades to the same answer digest. We inspected the generated edits before running them with restricted networking, a stripped environment and disposable trees. Repeated offline grading reproduced the controls, focused scores, upstream grades and archive result byte for byte.

| Artifact                            | SHA-256                                                            |
| ----------------------------------- | ------------------------------------------------------------------ |
| Manifest                            | `7d9bbe91771272b7d3fc5e8d0f58e2ba47218898269faa0d07543e76762df25d` |
| Repair plan                         | `d3a8437003776eebef91f862c570eed9ccb9c237deed128e7ea05e30c8324666` |
| Choice plan before input correction | `ac4507d881da16a73d3ed20b13d2d67414472bde6357deaf0f958fdbfc2627c0` |
| Executed choice plan                | `57878447d1091e68be5a740449d8514b425a232a3012dedcf08924fd18bb33ec` |
| Reviewed repairs                    | `5a7fc5cadc310f4ec6d31fd40ea35b2ad5d0b2e17758911cfd0853edc1fab521` |
| Choices                             | `b81b237043c973b7dac39171bd95724be7c458c563b46ccaf6663c7dbcdde1b3` |

These commands make no model requests. Only the preview and report need the local vault snapshot. The control checks can run independently on a public Click checkout.

```sh
b=evals/ingest/replay
f=evals/results/click-contrast
python="$run/venv/bin/python"
repo="$run/click"
"$python" -B "$b/contrast.py" "$repo"
"$python" -B "$b/contrast.py" "$repo" --candidate-suites
"$python" -B "$b/grade.py" "$repo" --contrast --controls
for kind in write choose; do
  node_modules/.bin/vite-node --script "$b/contrast.mjs" "$repo" "$f-snapshot.json" "$kind" --preview
done
"$python" -B "$b/grade.py" "$repo" "$f-write.jsonl" --contrast
```

After reviewing the printed diffs, set `REVIEWED_SHA256` to that exact batch digest. Run in a restricted, credential-free environment. The archive command checks the three previously reviewed batch digests before executing edits.

```sh
"$python" -B "$b/contrast.py" "$repo" --answers "$f-write.jsonl" --reviewed-sha256 "$REVIEWED_SHA256" > "$f-focused.json"
"$python" -B "$b/grade.py" "$repo" "$f-write.jsonl" --contrast --reviewed-sha256 "$REVIEWED_SHA256" > "$f-upstream.json"
node_modules/.bin/vite-node --script "$b/contrast-report.mjs" "$repo" "$f"
"$python" -B "$b/contrast_archive.py" "$repo" evals/results
```

## Next experiment

Use fresh reports and hide the fixes from the person writing the checks. Give a reviewer the report and the first three eligible decisions. Let them abstain or propose one executable compatibility check before seeing any candidate. Require it to pass on the original checkout and the later maintainer fix. Measure how often it catches a bad repair that passed the upstream suite, how often it rejects a compatible repair and how often the reviewer abstains. Include ordinary issues in the denominator. Keep production retrieval unchanged until this works on unseen reports.
