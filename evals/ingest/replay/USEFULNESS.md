# When should Lore supply an engineering memory?

The [prospective test](PROSPECTIVE.md) evaluates this rule on ten new issues. The budget figures below describe the earlier retrospective replay.

December 24, 2026 · Pallets Click · GPT-5.4 mini · 44 previously scored bugs

**A memory looks most useful when it identifies a specific behavior a plausible fix might break.** Three AI reviewers looked for this information without seeing the fixes or outcomes. Applying their choices to saved attempts reduced regressions with long notes. It did not improve the primary comparison against always supplying Lore’s top search result. Leave automatic retrieval and the approved memories unchanged.

## What changed when we withheld notes?

Each cell shows **clean repairs / attempts that broke an existing check**. Higher repairs and lower regressions are better. Each bug had three attempts. The same no-memory results are used for every comparison within a study.

| Study and candidate note   | Notes kept | Attempts | No note | Always show | Show selectively |
| -------------------------- | ---------: | -------: | ------: | ----------: | ---------------: |
| 24 · Automatic Lore        |      13/24 |       72 | 19 / 14 |     24 / 15 |          23 / 15 |
| 24 · Hand-selected summary |      19/24 |       72 | 19 / 14 |     22 / 16 |          22 / 15 |
| 20 · Labeled draft         |       9/20 |       60 | 20 / 10 |     19 / 21 |          22 / 11 |
| 20 · Original summary      |       8/20 |       60 | 20 / 10 |     19 / 16 |          21 / 11 |
| 20 · Unrelated control     |       0/20 |       60 | 20 / 10 |     15 / 14 |          20 / 10 |

**Automatic retrieval.** Showing 13 of 24 notes preserved four of the five extra clean repairs seen with all notes. It produced 23 clean repairs and 15 regressions, one fewer repair and the same number of regressions as always showing the retrieved note. Selective use solved at least one attempt on 11 issues, compared with 12 for always showing and nine for no memory.

**Labeled drafts.** Showing nine of 20 notes increased clean repairs from 19 to 22 and reduced regressions from 21 to 11 relative to showing all 20. Compared with no memory, the rule produced two extra repairs and one extra regression. Both policies solved 11 distinct tasks at least once. Withholding all 20 unrelated controls reproduced the no-memory baseline by construction.

### Where the change came from

This table compares attempts **with and without the candidate note on the same tasks**. The two groups have different bug difficulty. Compare the two outcomes within each row.

| Candidate             | Decision | Tasks | Attempts | Without note, repairs / regressions | With note, repairs / regressions |
| --------------------- | -------- | ----: | -------: | ----------------------------------: | -------------------------------: |
| Automatic Lore        | Show     |    13 |       39 |                               9 / 4 |                           13 / 5 |
| Automatic Lore        | Withhold |    11 |       33 |                             10 / 10 |                          11 / 10 |
| Hand-selected summary | Show     |    19 |       57 |                             12 / 11 |                          15 / 12 |
| Hand-selected summary | Withhold |     5 |       15 |                               7 / 3 |                            7 / 4 |
| Labeled draft         | Show     |     9 |       27 |                               8 / 5 |                           10 / 6 |
| Labeled draft         | Withhold |    11 |       33 |                              12 / 5 |                           9 / 15 |
| Original summary      | Show     |     8 |       24 |                               8 / 3 |                            9 / 4 |
| Original summary      | Withhold |    12 |       36 |                              12 / 7 |                          10 / 12 |
| Unrelated control     | Withhold |    20 |       60 |                             20 / 10 |                          15 / 14 |

The 11 rejected drafts are the clearest signal. Supplying those drafts broke existing checks in 15 of 33 attempts, compared with five unaided. Five tasks accounted for the entire ten-attempt difference. None of those 11 tasks had fewer regressions with the draft. The rejected automatic results were different. They added one clean repair overall and left the regression count unchanged.

- **A constraint the report leaves open.** [Typed boolean flags, #2897](https://github.com/pallets/click/issues/2897) asked for a flag to toggle correctly. [The earlier decision](https://github.com/pallets/click/pull/2829) also explained that ordinary option defaults must not be tested for truthiness. All three reviewers kept it. Clean repairs went from 0/3 to 2/3. [Patch inspection](INVESTIGATION.md) found that the passing answers preserved type normalization. The note does not mention that detail, so the mechanism remains uncertain.
- **Same component, different behavior.** [#2817](https://github.com/pallets/click/issues/2817) concerned exception handling in a test runner. The [selected draft](https://github.com/pallets/click/pull/2523) covered output stream ordering. All reviewers withheld it. The unaided attempts had two clean repairs and no regressions. The draft attempts had no clean repairs and two regressions.
- **A missed win.** All reviewers withheld a [warning rule](https://github.com/pallets/click/pull/2271) for a [translation bug](https://github.com/pallets/click/pull/3901). The note never says which text to translate. All three labeled attempts passed and all three unaided attempts failed.
- **A relevant note can still be inaccurate.** Reviewers kept the original [option completion synopsis](https://github.com/pallets/click/pull/2041) for [#2813](https://github.com/pallets/click/issues/2813). A [historical test](https://github.com/pallets/click/blob/ef11be6e49e19a055fe7e5a89f0f1f4062c68dba/tests/test_shell_completion.py#L113-L129) qualifies that synopsis. The one passing Lore answer failed a [supplemental behavior check](INVESTIGATION.md). Relevance review cannot replace evidence review.

### Uncertainty and sensitivity

Differences are selective use minus the named comparator, in percentage points with approximate 95% task bootstrap intervals. Positive regression differences mean more attempts broke an existing check. Every interval for clean repairs below includes zero.

| Candidate             | Comparator |         Clean repairs |           Regressions |
| --------------------- | ---------- | --------------------: | --------------------: |
| Automatic Lore        | Always     |   −1.4 (−6.9 to +2.8) |    0.0 (−4.2 to +4.2) |
| Automatic Lore        | None       |  +5.6 (−1.4 to +13.9) |   +1.4 (−5.6 to +9.7) |
| Labeled draft         | Always     | +5.0 (−10.0 to +16.7) | −16.7 (−31.7 to −3.3) |
| Labeled draft         | None       |  +3.3 (−3.3 to +11.7) |   +1.7 (−3.3 to +6.7) |
| Original summary      | Always     |  +3.3 (−5.0 to +13.3) |  −8.3 (−21.7 to +1.7) |
| Original summary      | None       |  +1.7 (−6.7 to +10.0) |   +1.7 (−3.3 to +6.7) |
| Hand-selected summary | Always     |    0.0 (−4.2 to +4.2) |    −1.4 (−4.2 to 0.0) |
| Hand-selected summary | None       |  +4.2 (−5.6 to +13.9) |   +1.4 (−6.9 to +9.7) |

**Exploratory checks added after scoring.** Could the same result come from showing fewer notes at random? We enumerated every subset of the same size, keeping each task’s three attempts together. A subset matched or beat the rule if it produced at least as many clean repairs and at most as many regressions. For automatic retrieval, 643,897 of 2,496,144 subsets (25.8%) matched both targets. For labeled drafts, 6,075 of 167,960 (3.6%) did. This describes these fixed outcomes. It is not a significance test on future bugs.

One [wrapping decision](https://github.com/pallets/click/pull/1872) supplied six labeled candidates. [#3362](https://github.com/pallets/click/issues/3362) alone contributed the entire net gain of two clean repairs over no memory. Excluding all six leaves 12 clean repairs and 11 regressions with selective use, 11 and 17 with all drafts, and 12 and 10 unaided in 42 attempts. The apparent clean-repair advantage over no memory disappears.

**Recommendation.** Keep the rule experimental. For a prospective check, choose independent issue reports and record the constraint and the decision to supply a memory before generating any repair. Compare with both controls and measure the cost of deciding. The strongest hypothesis is that withholding tangential, detailed notes prevents regressions. The current data cannot establish that automatic Lore retrieval needs this filter.

## Plan recorded before joining the ratings to outcomes

This is a retrospective test. We have already seen the results of the [24-issue retrieval study](STUDY.md) and [20-task format comparison](FORMATS.md). Three AI reviewers start with separate, empty conversation histories. They receive only a shuffled set of opaque IDs, paraphrased bug reports and the candidate notes. They cannot see task IDs, intended roles, target patches, tests, model answers, scores or one another’s judgments. The labels are judgments about the text available at decision time. Reviewers cannot verify the historical truth or current relevance of a note from this packet alone.

### Decision rule

Rate each pair independently and give a short reason naming the behavior or the mismatch.

- **Protect** if the note adds a concrete, applicable constraint that the bug report leaves open. The reviewer must name a plausible change it would rule out or a behavior that a fix must preserve. A specific compatibility requirement counts.
- **Repeat** if the note addresses the same behavior but only restates the request or its obvious implication.
- **Adjacent** if the note concerns related code but gives no applicable constraint, depends on an unsupported assumption, or conflicts with the request.
- **Unrelated** if it has no meaningful connection to the bug.

Supply the note only when at least two of three reviewers choose **Protect**. Otherwise supply no memory. Keep the same choice across all three attempts. No fallback search, outcome-based overrides or threshold tuning. Freeze the ratings and verify their digest before running the comparison.

### What we will measure

The primary test uses the actual top result from Lore for each of the 24 issues. We compare the rule with always supplying that result and with supplying nothing. A separate test uses the 20 original and 20 labeled hand-selected notes, scored separately. The 20 unrelated notes check false acceptance. The hand-selected alternative on the 24 issues is a sensitivity check. Identical report and note pairs receive one rating per reviewer, including when the same memory was chosen twice.

The outcome is the number of attempts that fix all initial failures and preserve all previously passing checks under both hash seeds. Invalid edits remain failures. We separately count attempts that break a previously passing test, incorrect or incomplete edits, generation time and tokens. We reconstruct each policy from saved outcomes for the exact action it takes. There is no new model generation, and reviewer effort is excluded from the generation totals.

Report the change in clean repairs and regressions within both the accepted and withheld groups. Also report policy totals, retention, reviewer agreement and paired differences across tasks using 10,000 bootstrap draws with seed 936. A favorable result should improve repairs without adding regressions, or reduce regressions without reducing repairs. A policy that simply repeats the baseline is not evidence of benefit. The studies have different selection mechanisms and difficulty, so keep their scores separate. This analysis can suggest a rule to validate prospectively. It cannot establish performance on new tasks.

## Audit and reproduction

The replay made no additional paid coding requests. The [shared guard](../coding/OPENAI.md#shared-spending-limit) still has $2.10 available from the $20 limit. Testing 20 new bugs with three attempts each with and without the same candidate note would require 120 requests and $3.60 in reservations. The selective policy could then be reconstructed from those two conditions.

The [279 ratings and reasons](usefulness-ratings.json) cover 93 distinct report and note pairs. Fifteen automatic notes were also the designated notes on the same issue. Each pair appears once per reviewer. Reviewers agreed on the exact label for 86/93. The counts with zero, one, two and three Protect votes were 51, 5, 2 and 35. All 24 automatic decisions were unanimous. All reviewers were AI agents. They worked separately and may share model biases.

### Generation usage for each replayed policy

These are the original generation times and tokens corresponding to the attempts selected. Durations sum request times, excluding grading, retrieval and review. The replay incurred no new API charges. The values for each policy include answers shared across identical prompts, so do not add them across rows. Invalid counts include malformed and incomplete edits. There was also one import failure in the 24-task baseline and one timeout with automatic retrieval always on.

| Candidate             | Policy    | Invalid | Seconds | Input tokens | Output tokens |
| --------------------- | --------- | ------: | ------: | -----------: | ------------: |
| Automatic Lore        | none      |       7 |   206.4 |       57,219 |        34,897 |
| Automatic Lore        | always    |       9 |   237.2 |       59,568 |        39,868 |
| Automatic Lore        | selective |       8 |   228.3 |       58,500 |        38,580 |
| Hand-selected summary | always    |       7 |   226.5 |       59,724 |        38,618 |
| Hand-selected summary | selective |       7 |   230.9 |       59,214 |        39,444 |
| Labeled draft         | none      |       7 |   210.9 |       43,869 |        29,815 |
| Labeled draft         | always    |       7 |   226.6 |       48,963 |        31,972 |
| Labeled draft         | selective |       8 |   220.6 |       46,170 |        31,274 |
| Original summary      | always    |       6 |   213.0 |       45,930 |        30,671 |
| Original summary      | selective |       7 |   213.8 |       44,706 |        30,079 |
| Unrelated control     | always    |       8 |   226.9 |       48,918 |        32,448 |
| Unrelated control     | selective |       7 |   210.9 |       43,869 |        29,815 |

### Per-task decisions

The arrows show the number of clean repairs and regressions without a note → with the candidate note. The rule uses the right side of each arrow for two or three Protect votes, and the left side otherwise. The key links each pair to its three judgments in the ratings file. Only public identifiers are shown.

#### Automatic Lore

| Report                                                | Earlier PR                                          | Protect votes | Clean repairs | Regressions | Pair key       |
| ----------------------------------------------------- | --------------------------------------------------- | ------------: | ------------: | ----------: | -------------- |
| [#2682](https://github.com/pallets/click/issues/2682) | [#1834](https://github.com/pallets/click/pull/1834) |             3 |         3 → 3 |       0 → 0 | `73d4c9e915d1` |
| [#2697](https://github.com/pallets/click/issues/2697) | [#2553](https://github.com/pallets/click/pull/2553) |             3 |         2 → 3 |       0 → 0 | `7fcaac88d990` |
| [#2703](https://github.com/pallets/click/issues/2703) | [#1622](https://github.com/pallets/click/pull/1622) |             3 |         0 → 0 |       0 → 0 | `5f38d8f4cd51` |
| [#2790](https://github.com/pallets/click/issues/2790) | [#557](https://github.com/pallets/click/pull/557)   |             3 |         0 → 0 |       0 → 2 | `04223364ccb7` |
| [#2809](https://github.com/pallets/click/issues/2809) | [#2622](https://github.com/pallets/click/pull/2622) |             0 |         0 → 0 |       0 → 0 | `62451ee303e7` |
| [#2813](https://github.com/pallets/click/issues/2813) | [#2041](https://github.com/pallets/click/pull/2041) |             3 |         0 → 1 |       1 → 0 | `24cad5df1fff` |
| [#2897](https://github.com/pallets/click/issues/2897) | [#2829](https://github.com/pallets/click/pull/2829) |             3 |         0 → 2 |       1 → 1 | `9b0653e4b35e` |
| [#2906](https://github.com/pallets/click/issues/2906) | [#1489](https://github.com/pallets/click/pull/1489) |             0 |         1 → 1 |       2 → 1 | `70f45d9603b5` |
| [#2971](https://github.com/pallets/click/issues/2971) | [#2696](https://github.com/pallets/click/pull/2696) |             3 |         2 → 3 |       0 → 0 | `d8fd82f8e658` |
| [#3019](https://github.com/pallets/click/issues/3019) | [#2093](https://github.com/pallets/click/pull/2093) |             3 |         0 → 0 |       2 → 1 | `fc35a420ff9b` |
| [#3059](https://github.com/pallets/click/issues/3059) | [#1489](https://github.com/pallets/click/pull/1489) |             3 |         0 → 0 |       0 → 0 | `9c3a93255ccf` |
| [#3066](https://github.com/pallets/click/issues/3066) | [#557](https://github.com/pallets/click/pull/557)   |             0 |         0 → 0 |       3 → 3 | `81d64f39f518` |
| [#3069](https://github.com/pallets/click/issues/3069) | [#2829](https://github.com/pallets/click/pull/2829) |             0 |         0 → 1 |       2 → 2 | `0f5e57a5b82c` |
| [#3071](https://github.com/pallets/click/issues/3071) | [#2829](https://github.com/pallets/click/pull/2829) |             0 |         2 → 2 |       0 → 0 | `dc44184d7e0f` |
| [#3084](https://github.com/pallets/click/issues/3084) | [#2829](https://github.com/pallets/click/pull/2829) |             3 |         2 → 1 |       0 → 0 | `24c7f0d0fce3` |
| [#3105](https://github.com/pallets/click/issues/3105) | [#2622](https://github.com/pallets/click/pull/2622) |             0 |         3 → 3 |       0 → 0 | `47cc2fced7ed` |
| [#3121](https://github.com/pallets/click/issues/3121) | [#2829](https://github.com/pallets/click/pull/2829) |             0 |         0 → 0 |       3 → 3 | `8a96916faf72` |
| [#3136](https://github.com/pallets/click/issues/3136) | [#3030](https://github.com/pallets/click/pull/3030) |             3 |         0 → 0 |       0 → 1 | `9d2f6cb400bf` |
| [#3360](https://github.com/pallets/click/issues/3360) | [#1872](https://github.com/pallets/click/pull/1872) |             0 |         2 → 3 |       0 → 0 | `734ea68a166c` |
| [#3449](https://github.com/pallets/click/issues/3449) | [#1834](https://github.com/pallets/click/pull/1834) |             0 |         0 → 0 |       0 → 0 | `1246ddae942a` |
| [#3487](https://github.com/pallets/click/issues/3487) | [#1146](https://github.com/pallets/click/pull/1146) |             0 |         2 → 1 |       0 → 1 | `36135c30e6c9` |
| [#3571](https://github.com/pallets/click/issues/3571) | [#1698](https://github.com/pallets/click/pull/1698) |             3 |         0 → 0 |       0 → 0 | `ac424b894f6d` |
| [#3731](https://github.com/pallets/click/issues/3731) | [#1572](https://github.com/pallets/click/pull/1572) |             3 |         0 → 0 |       0 → 0 | `ef38f0e9f5d9` |
| [#3802](https://github.com/pallets/click/issues/3802) | [#2969](https://github.com/pallets/click/pull/2969) |             0 |         0 → 0 |       0 → 0 | `19482950cc78` |

#### Labeled draft

| Report                                                | Earlier PR                                          | Protect votes | Clean repairs | Regressions | Pair key       |
| ----------------------------------------------------- | --------------------------------------------------- | ------------: | ------------: | ----------: | -------------- |
| [#2356](https://github.com/pallets/click/issues/2356) | [#1872](https://github.com/pallets/click/pull/1872) |             0 |         0 → 0 |       0 → 0 | `1a9f95ebc7d8` |
| [#2500](https://github.com/pallets/click/issues/2500) | [#1872](https://github.com/pallets/click/pull/1872) |             0 |         1 → 0 |       0 → 3 | `203934eb597e` |
| [#2632](https://github.com/pallets/click/issues/2632) | [#1872](https://github.com/pallets/click/pull/1872) |             0 |         3 → 3 |       0 → 0 | `b32e69b67c59` |
| [#2817](https://github.com/pallets/click/issues/2817) | [#2523](https://github.com/pallets/click/pull/2523) |             0 |         2 → 0 |       0 → 2 | `167089ca4dff` |
| [#2865](https://github.com/pallets/click/issues/2865) | [#1834](https://github.com/pallets/click/pull/1834) |             3 |         2 → 1 |       0 → 0 | `f579d650d20d` |
| [#2995](https://github.com/pallets/click/issues/2995) | [#2041](https://github.com/pallets/click/pull/2041) |             1 |         2 → 1 |       0 → 0 | `d048972a2d19` |
| [#3111](https://github.com/pallets/click/issues/3111) | [#3030](https://github.com/pallets/click/pull/3030) |             0 |         1 → 0 |       2 → 3 | `743980723a3a` |
| [#3145](https://github.com/pallets/click/issues/3145) | [#3030](https://github.com/pallets/click/pull/3030) |             3 |         1 → 1 |       1 → 2 | `e092da8fbeed` |
| [#3277](https://github.com/pallets/click/issues/3277) | [#1146](https://github.com/pallets/click/pull/1146) |             0 |         0 → 0 |       0 → 3 | `9a7cd89bc976` |
| [#3298](https://github.com/pallets/click/issues/3298) | [#2829](https://github.com/pallets/click/pull/2829) |             3 |         3 → 3 |       0 → 0 | `e6a618a95384` |
| [#3362](https://github.com/pallets/click/issues/3362) | [#1872](https://github.com/pallets/click/pull/1872) |             3 |         1 → 3 |       0 → 0 | `31d2ccd5b62f` |
| [#3416](https://github.com/pallets/click/issues/3416) | [#1572](https://github.com/pallets/click/pull/1572) |             3 |         0 → 0 |       2 → 1 | `295325d09860` |
| [#3677](https://github.com/pallets/click/pull/3677)   | [#1146](https://github.com/pallets/click/pull/1146) |             3 |         0 → 0 |       0 → 0 | `a2acfc300f71` |
| [#3728](https://github.com/pallets/click/pull/3728)   | [#557](https://github.com/pallets/click/pull/557)   |             1 |         0 → 0 |       3 → 3 | `6208d3fd23f4` |
| [#3805](https://github.com/pallets/click/pull/3805)   | [#3030](https://github.com/pallets/click/pull/3030) |             2 |         1 → 2 |       0 → 0 | `7f93a41eb518` |
| [#3860](https://github.com/pallets/click/pull/3860)   | [#1872](https://github.com/pallets/click/pull/1872) |             0 |         0 → 0 |       0 → 0 | `0cabadb3ba12` |
| [#3865](https://github.com/pallets/click/pull/3865)   | [#1872](https://github.com/pallets/click/pull/1872) |             0 |         3 → 2 |       0 → 1 | `b1c798bd357a` |
| [#3878](https://github.com/pallets/click/pull/3878)   | [#2934](https://github.com/pallets/click/pull/2934) |             3 |         0 → 0 |       0 → 1 | `f201145ea259` |
| [#3884](https://github.com/pallets/click/pull/3884)   | [#2696](https://github.com/pallets/click/pull/2696) |             3 |         0 → 0 |       2 → 2 | `e1678d060628` |
| [#3901](https://github.com/pallets/click/pull/3901)   | [#2271](https://github.com/pallets/click/pull/2271) |             0 |         0 → 3 |       0 → 0 | `b88832495a0b` |

### Replay offline

The [runner](usefulness.mjs) uses the historical Click checkout and the original local files under `evals/results`. It needs `click-study-snapshot.json`, `click-study-answers.jsonl`, `click-study-verified.json`, `click-formats.jsonl` and `click-formats-grades.json`. Keep those files private. The runner verifies the frozen two-seed grade files, request hashes, source checkout, assigned pages, answers, repeat counts and aggregate outcomes. The [earlier single-seed grades](STUDY.md#why-the-verified-count-changed) use the same answers but change two results, so an answer digest alone is insufficient.

```sh
replay=evals/ingest/replay
usefulness() {
  node_modules/.bin/vite-node --script "$replay/usefulness.mjs" "$run/click" evals/results "$@"
}
usefulness --score 47436ce2b1d06725dc6bcd6c13938138c60a5cf4738774ad84f226cfa9850c4d \
  > evals/results/click-usefulness-report.json
```

The digest covers the compact JSON serialization of the three ordered rating files. For a separate review, run `usefulness --packet A`, then repeat for B and C. Have each reviewer independently return a JSON array of `[id, label, reason]` entries in packet order, using lowercase labels. Save the arrays as `votes-A.json`, `votes-B.json` and `votes-C.json` in an isolated directory. Run `usefulness --freeze "$review_directory"` to verify, combine and print the ratings and their new digest. Keep those judgments separate from this study. No command in this workflow sends an API request, writes to Notion or executes model-generated Python.
