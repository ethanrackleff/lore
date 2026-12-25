# Does project history help a reviewer catch regressions?

December 25, 2026 · [Protocol and reproduction](PROTOCOL.md) · [Issue manifest](cases.json) · [Public results](results.json)

The [chronological follow-up](../chronology/README.md) removed future issues and seeded defects from test generation. Its results are separate from this patch review experiment.

**We found no reliable improvement from automatically adding history.** Direct review with history identified one more distinct defect and produced two more warnings on maintainer fixes. Executable checks written before seeing a patch caught six distinct defects in each condition. Keep the current approval and retrieval rules. These results do not justify blocking a merge based on an AI warning.

## What we compared

We reproduced 30 historical reports, 15 from Click and 15 from Jinja. The ten-report pilot and 20-report extension used three attempts per condition. We captured 39 accepted Click decisions and 25 [source-verified Jinja proposals](jinja-history.json) from the Notion vault. The proposals remain outside normal recall. The history condition ran the existing retrieval logic offline on the report and supplied up to three eligible summaries. Other inputs were identical within each comparison.

The selected upstream test modules failed 77 times on the original code. All 1,900 active checks passed on the maintainer revisions, with 47 skips unchanged. We reran both controls and reproduced the counts. We then tested deliberately faulty variations of the fixes. An executable example had to pass on both original and maintainer code and fail on the variant.

We verified 24 variants. Upstream tests caught five. We preferentially selected variants that passed those tests, so **19 survivors is a study design choice, not an estimate of how often maintainers miss bugs**. Click #1525 and #1446 and Jinja #1510, #1573, #1463 and #1561 had no verified variant after three attempts. They remain in the reference and coverage counts.

## Results beyond the upstream tests

Each condition had 57 chances to identify a regression across 19 surviving variants, plus 90 chances to flag a maintainer fix across all 30 reports. A distinct catch requires at least one successful attempt. The three attempts for each issue are correlated.

| Method                       | Correct detections | Distinct defects | Warnings on fixes | Warning precision |
| ---------------------------- | -----------------: | ---------------: | ----------------: | ----------------: |
| Direct review                |              41/57 |            14/19 |             37/90 |       41/85 (48%) |
| Direct review with history   |              44/57 |            15/19 |             39/90 |       44/87 (51%) |
| Generated check              |              11/57 |             6/19 |              8/90 |       11/19 (58%) |
| Generated check with history |              11/57 |             6/19 |              7/90 |       11/18 (61%) |

Precision divides credited detections by all warnings in this particular mix of surviving variants and references. Both direct reviewers flagged 48/57 faulty patches. Two AI evaluators independently agreed on all 124 warnings across **all** verified variants. They credited 106 for describing the demonstrated failure and excluded 18 for naming another problem. A warning on a maintainer fix counted as a false alarm even if a separate concern might be valid. Generated checks earn credit only when they pass on the original and the reference and then fail on the variant.

With history, direct review gained **5.3 percentage points** per attempt. The paired 95% bootstrap interval over issues was 0.0 to +14.0 points. Two issues improved and 17 tied. Generated checks gained **0.0 points** with an interval of −10.5 to +8.8. Three issues improved, two declined and 14 tied. Warnings on maintainer fixes changed by +2.2 points for review (−7.8 to +12.2) and −1.1 for checks (−6.7 to +3.3). These intervals describe this curated sample.

### Where the extra catch came from

In [Jinja #2025](https://github.com/pallets/jinja/issues/2025), the faulty patch broke chained lookup of a string key such as `u["__setstate__"]`. Reviewers with history named that failure twice. Reviewers without history identified a different real risk involving non-string keys. Both groups also flagged the maintainer fix twice. The designated earlier decision ranked outside the three supplied notes. The difference in credit does not show that Lore delivered the missing rule.

In [Click #1339](https://github.com/pallets/click/issues/1339), one extra attempt with history detected a change to how a group shared a caller's dictionary. The independent [behavior audit](contract-audit.json) questioned whether this was a promised behavior. Excluding five disputed variants left 15 survivors. Direct review scored 39/45 without history and 41/45 with it. Generated checks scored 7/45 each. This was a secondary analysis.

We also asked after scoring whether a reviewer could **distinguish the faulty patch from the maintainer fix**. We required two of three correct detections and two explicit clearances of the reference. Missing responses never counted as clearances. Direct review passed this test on **9/19 issues in both conditions**. Generated checks did so on 3/19 without history and 4/19 with history. A majority of direct reviewers flagged 12/30 maintainer fixes without history and 15/30 with it.

## Retrieval and coverage

| Group                                 | Surviving variants | Direct review without → with history | Generated checks without → with history |
| ------------------------------------- | -----------------: | -----------------------------------: | --------------------------------------: |
| Pilot                                 |                  8 |                        21/24 → 21/24 |                             3/24 → 3/24 |
| Extension                             |                 11 |                        20/33 → 23/33 |                             8/33 → 8/33 |
| Ordinary reports                      |                 10 |                        23/30 → 24/30 |                             9/30 → 7/30 |
| Reports selected for a prior decision |                  9 |                        18/27 → 20/27 |                             2/27 → 4/27 |
| Click                                 |                 10 |                        20/30 → 21/30 |                             6/30 → 5/30 |
| Jinja                                 |                  9 |                        21/27 → 23/27 |                             5/27 → 6/27 |

Each pair of rows partitions the same sample. The preselected decision ranked first on 2/15 targeted reports and in the top three on 8/15. Only five of those eight had surviving variants. On these five, direct review scored 12/15 in both conditions. Generated checks scored 1/15 without history and 3/15 with it. The sample is too small to attribute this difference to retrieval.

Of 180 generated checks, 138 passed both controls, 15 failed on a maintainer fix and 27 were invalid or ineligible. None explicitly abstained. At least one usable check covered 27/30 reports without history and 28/30 with it. Of 324 reviews, 21 were incomplete, ten without history and eleven with it. They earned no credit. Six of 60 variant requests also ended incomplete. No report was replaced because of a model outcome.

## Cost and next step

| Work                          | Requests | Input tokens | Output tokens | Mean request time | Estimated cost |
| ----------------------------- | -------: | -----------: | ------------: | ----------------: | -------------: |
| Direct review                 |      162 |      170,700 |       101,327 |            9.44 s |         $1.947 |
| Direct review with history    |      162 |      186,249 |       103,554 |            9.79 s |         $2.019 |
| Generated checks              |       90 |       60,165 |        53,539 |            9.78 s |         $0.954 |
| Generated checks with history |       90 |       68,778 |        55,306 |            9.86 s |         $1.002 |
| Faulty variant authoring      |       60 |      121,284 |        89,090 |           18.45 s |         $1.640 |

The new study used **564 requests, 607,176 input tokens and 402,816 output tokens**. The journal reconciled to **$7.56 of $25** with $17.44 unused and no pending reservations. This estimate uses [GPT-5.4 standard rates](https://developers.openai.com/api/docs/models/gpt-5.4) without cache discounts and rounds each request up to a microdollar. It is separate from the [prior study budget](../replay/CONTRAST.md#budget). Request times overlap under concurrency. Costs exclude local execution and human or evaluator time.

The next useful experiment would compare no history, automatic retrieval and a verified relevant decision on the same fresh patches. Choose the rule before reading the patch, include naturally occurring regressions and score whether the reviewer both identifies the defect and clears the correct fix. That would separate retrieval failures from an inability to use a good decision. The current study uses seeded faults and curated excerpts, and has no forced-relevant condition.
