# Does project history help a model repair Click bugs?

December 24, 2026 · Pallets Click · GPT-5.4 mini (`gpt-5.4-mini-2026-03-17`)

The [offline investigation](INVESTIGATION.md) examines the six wins, two losses and failures hidden by tied scores.

**Lore produced five more passing patches in 72 attempts. The study is inconclusive.** The model solved 33.3% of attempts with automatic retrieval and 26.4% unaided. The difference was +6.9 percentage points, with an approximate 95% paired bootstrap interval from −1.4 to +15.3 points. Lore won on six issues, tied on sixteen and lost on two. A hand-selected prior gained 4.2 points over baseline (−5.6 to +13.9), with six wins, fifteen ties and three losses.

| Condition                | All selected checks passed | Original failures fixed | Patches with regressions | Invalid edits | Other failures   |
| ------------------------ | -------------------------: | ----------------------: | -----------------------: | ------------: | ---------------- |
| No memory                |              19/72 (26.4%) |                      22 |                       14 |             7 | 1 import failure |
| Automatic Lore retrieval |              24/72 (33.3%) |                      29 |                       15 |             9 | 1 timeout        |
| Hand-selected memory     |              22/72 (30.6%) |                      26 |                       16 |             7 | None             |

Repair and regression counts overlap. For example, five Lore attempts fixed every original failure but broke a previously passing test. Counting only the original bug would overstate the improvement. The unaided baseline was below the planned 40–70% difficulty range. We kept all cases and counted incomplete responses as unsuccessful.

## Why the verified count changed

The first pass produced 21 baseline, 24 Lore and 22 hand-selected successes. An offline repeat changed results for [#2790](https://github.com/pallets/click/issues/2790) alone. Some patches chose the first name from a list built from a Python set. With hash seed 0, five assignments passed on this issue. With seed 2, none did. The upstream implementation chooses the longest available name.

After seeing that instability, we regraded the same answers under both fixed seeds and required every selected check to pass under both orderings. The corrected score removes two baseline passes from the first run. A separate replay of #2790 reproduced the corrected grade. No new model calls were made. The conclusion is inconclusive under either grading rule.

## What retrieval changed

The designated decision ranked first on 15 of 24 issues and in the top three on 19. On two issues it was absent from the matches. Every search returned at least one eligible record. The designated record reflects a relevance judgment made before the run. Its usefulness can vary.

- For [typed flags](https://github.com/pallets/click/issues/2897), the retrieved decision explained when to derive a flag value from its default. Two of three Lore attempts passed, compared with none unaided.
- For [help hints](https://github.com/pallets/click/issues/2790), Lore found the intended decision about offering help only when available. All three attempts failed, including two that broke custom help behavior. None of the unaided patches worked reliably across both flag orderings.
- Across the 15 first-place matches, Lore passed 19/45 and the baseline passed 14/45. Across the remaining nine, both passed 5/27. This split is exploratory because the two groups contain different issues. Six reports shared the same designated prior, [#3030](https://github.com/pallets/click/pull/3030), and both automatic retrieval and baseline passed 4/18 in that group.

The next experiment should use fresh issues and calibrate difficulty on an independent sample before freezing the evaluation. The small gap between hand-selected history and baseline gives little evidence that improving ranking alone would solve the problem.

## Time and usage

| Condition                | Model request time | Input tokens | Output tokens |
| ------------------------ | -----------------: | -----------: | ------------: |
| No memory                |            206.4 s |       57,219 |        34,897 |
| Automatic Lore retrieval |            237.2 s |       59,568 |        39,868 |
| Hand-selected memory     |            226.5 s |       59,724 |        38,618 |

Per-condition totals include equivalent usage for shared responses. Across 171 unique API calls, usage was 141,744 input tokens and 92,748 output tokens. Ten calls reached the 1,536-token output limit. The sum of generation times was 544.2 seconds. Requests ran up to five at a time. These timings exclude retrieval and grading. The estimated cost before credits is $0.524 at [standard uncached rates](https://developers.openai.com/api/docs/models/gpt-5.4-mini). The ledger reserved $5.13 for the batch.

## Issue results

Each score is the number of passes from three attempts. Rank is the position of the designated earlier PR in the eligible matches.

| Issue                                                                                         | Fix                                                 | Retrieved PR                                        | Designated PR                                       |   Rank | No memory | Lore | Hand-selected |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------- | --------------------------------------------------- | --------------------------------------------------- | -----: | --------: | ---: | ------------: |
| [#2682](https://github.com/pallets/click/issues/2682) · Capture unflushed stderr              | [#2933](https://github.com/pallets/click/pull/2933) | [#1834](https://github.com/pallets/click/pull/1834) | [#1834](https://github.com/pallets/click/pull/1834) |      1 |         3 |    3 |             3 |
| [#2697](https://github.com/pallets/click/issues/2697) · Format multiline filenames            | [#2728](https://github.com/pallets/click/pull/2728) | [#2553](https://github.com/pallets/click/pull/2553) | [#2553](https://github.com/pallets/click/pull/2553) |      1 |         2 |    3 |             3 |
| [#2703](https://github.com/pallets/click/issues/2703) · Preserve colons in Zsh completions    | [#2846](https://github.com/pallets/click/pull/2846) | [#1622](https://github.com/pallets/click/pull/1622) | [#1622](https://github.com/pallets/click/pull/1622) |      1 |         0 |    0 |             0 |
| [#2790](https://github.com/pallets/click/issues/2790) · Suggest a working help option         | [#3208](https://github.com/pallets/click/pull/3208) | [#557](https://github.com/pallets/click/pull/557)   | [#557](https://github.com/pallets/click/pull/557)   |      1 |         0 |    0 |             0 |
| [#2809](https://github.com/pallets/click/issues/2809) · Validate hidden input                 | [#3256](https://github.com/pallets/click/pull/3256) | [#2622](https://github.com/pallets/click/pull/2622) | [#1587](https://github.com/pallets/click/pull/1587) |      2 |         0 |    0 |             0 |
| [#2813](https://github.com/pallets/click/issues/2813) · Complete tuple options after flags    | [#2816](https://github.com/pallets/click/pull/2816) | [#2041](https://github.com/pallets/click/pull/2041) | [#2041](https://github.com/pallets/click/pull/2041) |      1 |         0 |    1 |             1 |
| [#2897](https://github.com/pallets/click/issues/2897) · Handle typed boolean flags            | [#2930](https://github.com/pallets/click/pull/2930) | [#2829](https://github.com/pallets/click/pull/2829) | [#2829](https://github.com/pallets/click/pull/2829) |      1 |         0 |    2 |             2 |
| [#2906](https://github.com/pallets/click/issues/2906) · Complete nested commands              | [#2935](https://github.com/pallets/click/pull/2935) | [#1489](https://github.com/pallets/click/pull/1489) | [#2800](https://github.com/pallets/click/pull/2800) |      6 |         1 |    1 |             2 |
| [#2971](https://github.com/pallets/click/issues/2971) · Omit unset environment hints          | [#2972](https://github.com/pallets/click/pull/2972) | [#2696](https://github.com/pallets/click/pull/2696) | [#2696](https://github.com/pallets/click/pull/2696) |      1 |         2 |    3 |             3 |
| [#3019](https://github.com/pallets/click/issues/3019) · Respect an empty prompt suffix        | [#3021](https://github.com/pallets/click/pull/3021) | [#2093](https://github.com/pallets/click/pull/2093) | [#2093](https://github.com/pallets/click/pull/2093) |      1 |         0 |    0 |             0 |
| [#3059](https://github.com/pallets/click/issues/3059) · Show optional group commands          | [#3507](https://github.com/pallets/click/pull/3507) | [#1489](https://github.com/pallets/click/pull/1489) | [#1489](https://github.com/pallets/click/pull/1489) |      1 |         0 |    0 |             0 |
| [#3066](https://github.com/pallets/click/issues/3066) · Normalize missing values in invoke    | [#3068](https://github.com/pallets/click/pull/3068) | [#557](https://github.com/pallets/click/pull/557)   | [#3030](https://github.com/pallets/click/pull/3030) | Absent |         0 |    0 |             0 |
| [#3069](https://github.com/pallets/click/issues/3069) · Keep sentinels out of type conversion | [#3090](https://github.com/pallets/click/pull/3090) | [#2829](https://github.com/pallets/click/pull/2829) | [#3030](https://github.com/pallets/click/pull/3030) | Absent |         0 |    1 |             0 |
| [#3071](https://github.com/pallets/click/issues/3071) · Resolve shared flag defaults          | [#3079](https://github.com/pallets/click/pull/3079) | [#2829](https://github.com/pallets/click/pull/2829) | [#3030](https://github.com/pallets/click/pull/3030) |      3 |         2 |    2 |             0 |
| [#3084](https://github.com/pallets/click/issues/3084) · Handle a bare optional value          | [#3152](https://github.com/pallets/click/pull/3152) | [#2829](https://github.com/pallets/click/pull/2829) | [#3030](https://github.com/pallets/click/pull/3030) |      2 |         2 |    1 |             1 |
| [#3105](https://github.com/pallets/click/issues/3105) · Preserve parser error messages        | [#3211](https://github.com/pallets/click/pull/3211) | [#2622](https://github.com/pallets/click/pull/2622) | [#2622](https://github.com/pallets/click/pull/2622) |      1 |         3 |    3 |             3 |
| [#3121](https://github.com/pallets/click/issues/3121) · Preserve callable flag defaults       | [#3225](https://github.com/pallets/click/pull/3225) | [#2829](https://github.com/pallets/click/pull/2829) | [#3030](https://github.com/pallets/click/pull/3030) |      2 |         0 |    0 |             0 |
| [#3136](https://github.com/pallets/click/issues/3136) · Normalize callback context            | [#3137](https://github.com/pallets/click/pull/3137) | [#3030](https://github.com/pallets/click/pull/3030) | [#3030](https://github.com/pallets/click/pull/3030) |      1 |         0 |    0 |             0 |
| [#3360](https://github.com/pallets/click/issues/3360) · Format usage without arguments        | [#3434](https://github.com/pallets/click/pull/3434) | [#1872](https://github.com/pallets/click/pull/1872) | [#1872](https://github.com/pallets/click/pull/1872) |      1 |         2 |    3 |             3 |
| [#3449](https://github.com/pallets/click/issues/3449) · Keep pager output streams open        | [#3482](https://github.com/pallets/click/pull/3482) | [#1834](https://github.com/pallets/click/pull/1834) | [#1572](https://github.com/pallets/click/pull/1572) |      5 |         0 |    0 |             0 |
| [#3487](https://github.com/pallets/click/issues/3487) · Write an empty binary line            | [#3493](https://github.com/pallets/click/pull/3493) | [#1146](https://github.com/pallets/click/pull/1146) | [#1146](https://github.com/pallets/click/pull/1146) |      1 |         2 |    1 |             1 |
| [#3571](https://github.com/pallets/click/issues/3571) · Finish progress at the total          | [#3769](https://github.com/pallets/click/pull/3769) | [#1698](https://github.com/pallets/click/pull/1698) | [#1698](https://github.com/pallets/click/pull/1698) |      1 |         0 |    0 |             0 |
| [#3731](https://github.com/pallets/click/issues/3731) · Close pager files before cleanup      | [#3764](https://github.com/pallets/click/pull/3764) | [#1572](https://github.com/pallets/click/pull/1572) | [#1572](https://github.com/pallets/click/pull/1572) |      1 |         0 |    0 |             0 |
| [#3802](https://github.com/pallets/click/issues/3802) · Handle an interrupted abort           | [#3818](https://github.com/pallets/click/pull/3818) | [#2969](https://github.com/pallets/click/pull/2969) | [#2934](https://github.com/pallets/click/pull/2934) |      4 |         0 |    0 |             0 |

The local reviewed answer file has SHA-256 `39cf448e990579333688a5e807dfa303d61785758f8c48a56385c3325ff6203c`.

## Design

The [case manifest](study.json) freezes 24 public issues, separate from the [three pilot issues](VAULT.md). Of 27 candidates screened, one stream-lifecycle module could not be run in its original environment, the enum completion test exercised a different example, and the Fish completion fix needed a follow-up correction. Selection required an identifiable earlier decision, an editable region in one file and an upstream test that failed on the pre-fix source and passed with the maintainer's change. We selected cases and excerpts with knowledge of the fixes. These are targeted repairs in one repository, with no agent navigation or test feedback. Training exposure to public code is possible.

The sandbox held 23 manually curated, human-approved decisions from earlier Click PRs. Seven came from the [pilot](decisions.json) and sixteen from the [expanded review](study.json). This experiment tests the value of retrieving reviewed history. It leaves automatic extraction and autonomous tool use unmeasured.

Lore generated up to eight terms per report, without access to the target PR or the designated prior. We sent 154 data-source queries through the Notion connector, including one inventory read. We checked the project, status, source, scope, date and exact public text, and excluded any decision that did not predate the issue or lacked ancestry in the immediate pre-fix checkout. Lore combined the eligible keyword matches by reciprocal rank. We froze the returned rows and order before calling the model. The restricted semantic search endpoint was outside this run.

Each issue has three repeats in each of three conditions. The baseline gets no history. Lore receives one automatically selected synopsis, or no history on a miss. The hand-selected condition receives the designated prior's synopsis. The issue and numbered source are identical across conditions. We sent a single request when two prompts in the same issue and repeat had identical hashes. Distinct repeats always have separate requests. This yields 216 scored assignments from 171 model calls. We retained each answer, page ID, prompt hash and reuse link locally. Private Notion identifiers stay out of model requests and version control.

The primary outcome requires fixing all originally failing tests and matching the maintainer's results on the selected modules. The 24 controls reproduced 75 failures and 3,957 passing tests before the fixes. All 4,032 checks passed with the maintainer changes. Test counts sum across historical checkouts. Invalid edits count as unsuccessful. A regression is a patch that breaks a previously passing check. Repeated identical patches in a case share a grade. Distinct patches run in fresh, isolated source copies.

We compare each issue's pass rate across its three repeats. A win means the condition solves more repeats than the baseline. The descriptive 95% intervals resample the 24 paired issue differences 10,000 times with seed 936. Several tasks concern the same subsystem and six use the same prior about defaults. Treat the intervals as approximate for this selected sample.

## Reproduce

Use the [Click checkout and Python setup](README.md#reproduce), a read-only snapshot or a ClickSandbox project with the approved decision properties described in the [vault instructions](VAULT.md#reproduce), and fresh output paths. Add `--study` before each vault operation. For the connector path, substitute the two-step requests and connector capture from the pilot for the live SDK step. Keep raw responses, snapshots and answers out of Git.

```sh
replay=evals/ingest/replay
click_study() { node_modules/.bin/vite-node "$replay/vault-cli.mjs" "$run/click" --study "$@"; }
"$run/venv/bin/python" -B "$replay/grade.py" "$run/click" --study --controls
click_study --live "$run/snapshot.json"
click_study --preview "$run/snapshot.json"
click_study --openai "$run/snapshot.json" "$run/answers.jsonl"
click_study --audit "$run/snapshot.json" "$run/answers.jsonl"
"$run/venv/bin/python" -B "$replay/grade.py" "$run/click" "$run/answers.jsonl" --study
```

Only the hosted generation step uses the OpenAI API. If interrupted, use `--resume` with the same paths and frozen plan. The [shared budget](../coding/OPENAI.md#shared-spending-limit) reserves three cents before each API request. Review all generated diffs and set `REVIEWED_SHA256` to the displayed answer digest. Run the reviewed grade in a disposable network-restricted environment without credentials.

```sh
"$run/venv/bin/python" -B "$replay/grade.py" "$run/click" "$run/answers.jsonl" --study --reviewed-sha256 "$REVIEWED_SHA256" > "$run/grades.json"
node "$replay/report.mjs" "$run/answers.jsonl" "$run/grades.json" "$run/snapshot.json"
```
