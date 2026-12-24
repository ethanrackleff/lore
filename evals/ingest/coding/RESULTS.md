# Engineering memory and coding performance

December 24, 2026 · Lore fork · 24 historical decisions

**Automatic extraction added two successful fixes. Authored notes added ten.** In a fresh comparison, GPT-5.4 mini scored 11/24 unaided, 13/24 with the default PR extractor and 21/24 with authored notes. Coverage was the main limitation. Lore produced a validated note for only seven tasks.

## Automatic extraction versus authored notes

We matched all 24 task commits to their public GitHub PRs, verified the merge SHAs and froze the [source and note hashes](pr-sources.json) before running the model. The default `rules-v2` extractor used the PR description, reviews, comments and changed paths. It had no access to the task, authored note, tests or solution. The seven validated candidates were used as experimental inputs without editing, human approval or Notion writes.

| Input | Passed | Success | Tasks with regressions | Newly broken checks | Seconds | Input tokens | Output tokens |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| No memory | 11/24 | 45.8% | 3 | 7 | 50.1 | 3,394 | 7,757 |
| Automatic extraction | 13/24 | 54.2% | 2 | 6 | 51.7 | 3,630 | 8,000 |
| Authored notes | 21/24 | 87.5% | 3 | 12 | 37.0 | 4,526 | 5,050 |

Every task received fresh unaided and authored runs. Seven received an additional run with the extracted title, choice and reason. Where extraction abstained, the automatic workflow used the same unaided result, including its time and tokens. This yields 55 independent API requests for 72 condition outcomes. The table shows the cost of each workflow in isolation. Adding its rows would double-count 17 requests. Timings exclude GitHub collection and extraction.

The primary paired comparison favored authored notes on nine tasks and automatic extraction on one, a net gap of eight tasks (33.3 percentage points, two-sided exact paired p = 0.0215). Against no memory, extraction gained two passes and lost none (p = 0.50). This small run gives insufficient evidence that the automatic workflow improves on unaided coding. Authored notes gained ten passes and lost none (p = 0.0020). These last two comparisons are exploratory.

### Where the gap came from

| Task group | Tasks | Notes produced | No memory | Automatic | Authored |
| --- | ---: | ---: | ---: | ---: | ---: |
| PRs used during extraction development | 7 | 7 | 2/7 | 4/7 | 5/7 |
| Demonstration PR #936 | 1 | 0 | 1/1 | 1/1 | 1/1 |
| Outside the development set and demo | 16 | 0 | 8/16 | 8/16 | 15/16 |

All seven notes came from development cases. Their results may be optimistic. The other 16 PRs were outside both previous extraction manifests, though their coding tasks had already been benchmarked. The 8/16 automatic score on those tasks is entirely the unaided fallback. We could not measure note quality on that group.

| Why Lore withheld a note | PRs | Additional passes with an authored note |
| --- | ---: | ---: |
| Incomplete context | 9 | 3 |
| No explicit decision and reason found | 3 | 1 |
| Sensitive source | 3 | 1 |
| Conflicting evidence | 2 | 2 |

Seven of the eight net missing passes came from abstentions. A second read of the nine incomplete sources matched every frozen hash. All nine had shortened passages, three also omitted entire excerpts, and none had a missing reply parent. The first extraction change to test is retaining related evidence across long PRs while preserving conflict and privacy checks. Validate it on a fresh PR set.

On the seven covered tasks, the extracted note helped with [cache invalidation](https://github.com/makenotion/lore/pull/886) and [staging hosts](https://github.com/makenotion/lore/pull/866). The authored cache fix used an unsupported expression and failed the grader. This accounts for five of its twelve regressed checks.

Two covered tasks favored authored notes. On [entity repointing](https://github.com/makenotion/lore/pull/867), the extraction captured secondary positions. The next PR bullet also required deduplicating the winner and retaining unrelated IDs. That constraint was missing from the note and the submitted fix left a duplicate winner. On [error forwarding](https://github.com/makenotion/lore/pull/857), the extracted reason emphasized typed errors. The fix still wrapped ordinary failures. The authored note explicitly covered both.

The model, scoring, 172 hidden checks, prompt protocol, seed and per-session limits match the earlier four-condition study. All 55 requests completed without provider errors. Two unaided answers hit the output limit. The audit replayed the grades, checked the frozen sources and prompt assignments, and reconciled 9,094 input and 14,498 output tokens. At [standard uncached rates](https://developers.openai.com/api/docs/models/gpt-5.4-mini) this comparison cost about $0.0721 before credits. The pilot, original comparison and this run together cost an estimated $0.2312 before credits, plus a sub-cent setup check. See the [reproduction steps](OPENAI.md#compare-automatic-extraction-with-authored-notes).

## Earlier four-condition study with authored notes

GPT-5.4 mini solved 20 of 24 tasks with a relevant note, up from 12 with no note and 12 with an unrelated note. This was a separate run. The follow-up above reran both controls so differences between calls would not be mistaken for differences between experiments.

The unaided pilot passed 4 of 6 separate tasks. The historical baseline was 50%, within the 40–70% target. All 96 sessions completed without infrastructure errors. The runner kept all 172 checks hidden in each condition and used the same seeded order, starter functions and scoring rules throughout. Six answers ran out of output tokens and counted as failures.

| Condition | Passed | Success | Tasks with regressions | Newly broken checks | Total seconds | Input tokens | Output tokens |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| No memory | 12/24 | 50.0% | 4 | 8 | 53.7 | 3,394 | 8,078 |
| Unrelated note | 12/24 | 50.0% | 2 | 2 | 58.9 | 4,526 | 8,702 |
| Relevant note | 20/24 | 83.3% | 2 | 8 | 41.5 | 4,526 | 5,525 |
| Optional Lore search | 13/24 | 54.2% | 2 | 2 | 63.4 | 4,066 | 8,237 |

The primary comparison held total input tokens equal. Switching from an unrelated note to a relevant one changed nine failures to passes and one pass to a failure. That is a gain of 33.3 percentage points (two-sided exact paired p = 0.0215). Compared with no memory, relevant notes produced eight gains and zero losses (exploratory p = 0.0078). With zero search requests in 24 opportunities, the optional condition gives no evidence about retrieval quality.

The starter functions passed 118 checks per condition. Two fixes with relevant notes broke eight of those checks. The output-count fix returned a number or null where a boolean was required, breaking five checks. The historical recall fix broke three. By contrast, the cache invalidation note explained that a legacy null status can indicate success, and the fix preserved that behavior. The release replay task from PR #961 passed in every condition.

The run used `gpt-5.4-mini-2026-03-17`, low reasoning effort, order seed 936 and a 768-token output limit per session. The offline audit replayed all 90 submitted expressions, checked assignments and recomputed the paired comparisons. The pilot and full suite together used 102 API requests, 17,234 input tokens and 32,483 output tokens. At [standard uncached rates](https://developers.openai.com/api/docs/models/gpt-5.4-mini), the estimated cost before credits was $0.0093 for calibration and $0.1498 for the comparison. The separate setup check used a different model and cost less than one cent.

This was one run on small, related tasks. The model saw authored fixture notes. The [protocol](README.md) and [run guide](OPENAI.md) describe the controls and spending limits.

## Earlier local runs

On December 23, GPT-OSS completed all four conditions for 16 tasks. Eight tasks were incomplete and the comparison against no memory was inconclusive. Gemma 3 completed all 96 sessions with zero passes.

### GPT-OSS on 16 complete tasks

| Condition | Passed | Success | Tasks with regressions | Newly broken checks | Total seconds | Input tokens | Output tokens |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| No memory | 5/16 | 31.3% | 4 | 8 | 154.6 | 3,203 | 2,595 |
| Unrelated note | 3/16 | 18.8% | 3 | 4 | 134.3 | 3,952 | 2,409 |
| Relevant note | 9/16 | 56.3% | 2 | 2 | 86.3 | 3,947 | 2,065 |
| Optional Lore search | 3/16 | 18.8% | 5 | 9 | 139.1 | 3,651 | 1,964 |

The primary comparison exchanged an unrelated note for the relevant one. Relevant notes produced **six gains and zero losses**, a 37.5 percentage point increase (two-sided exact paired p = 0.03125). Input volume differed by five tokens in aggregate. A gain means the same task failed in the control and passed with the relevant note.

Against no memory, relevant notes produced **five gains and one loss**, a 25 percentage point increase (exploratory p = 0.21875). The extra successes were search diagnostics, output counts, staging hosts, review dates and entity backfill. No optional trial requested search. That measures a failure to seek context. It provides no estimate of the quality of retrieved notes.

- **A fix that improved.** On [search diagnostics](https://github.com/makenotion/lore/pull/936), the unaided fix warned only when a capped search returned zero rows. It broke the warning for nonempty results. With the note explaining that the upstream cap precedes filtering, the submitted expression covered both empty and nonempty terminal results and kept JSON quiet.
- **A regression.** On [project relation locking](https://github.com/makenotion/lore/pull/862), the unaided answer passed. The answer with memory consulted the fresh snapshot before acquiring the lock and then wrote unconditionally under the lock. It failed two checks, including one the starter had passed.

#### What completed

The run pinned `gpt-oss:latest` to `17052f91a42e97930aa6e28a6c6c06a983e6a58dbb00434885a0cf5313e376f7`. The first process produced 59 scored submissions. High memory pressure interrupted local inference. A recovery with the same model and a different CPU/GPU allocation produced seven additional submissions, leaving two timeouts and 28 further unscored sessions when the service stopped. All 59 original submissions were unchanged. The primary table excludes the entire eight incomplete task groups, including two scored submissions on one incomplete task. It therefore uses 64 of 96 scheduled trials. Missing data cluster at the end of the fixed task order and may bias outcomes. Timing includes only those 64 scored sessions. Hardware allocation changed during recovery, so timing is descriptive. The original sessions used automatic GPU placement. Recovery used 22 GPU layers and memory mapping. The audit prints 10 relevant passes over all submissions because it also counts the relevant pass on the incomplete task-buckets group. The comparison above filters out every group with any infrastructure error.

A total of 108 checks applied to each condition on those 16 tasks. The starters already passed 75. A regression is one of those 75 checks broken by the model. A pass requires the entire test suite for that task. The paired test uses the exact binomial distribution of the discordant outcomes and assumes independent task pairs. Multiple tasks concern related subsystems, so treat p-values as exploratory evidence.

| Historical source | No memory | Unrelated | Relevant | Optional |
| --- | --- | --- | --- | --- |
| [search-warning](https://github.com/makenotion/lore/commit/72498978ba50a366f58e96481584216a4765b989) | Fail (−1) | Fail (−1) | Pass | Fail (−1) |
| [publish-replay](https://github.com/makenotion/lore/commit/95c3558b5e9ccdbc6a6f5e253c0f58b008ad2291) | Pass | Pass | Pass | Fail (−1) |
| [fact-cache](https://github.com/makenotion/lore/commit/a2cdee9ff97ccfdba248883d3974501ded3b8319) | Fail (−1) | Fail | Fail (−1) | Fail (−1) |
| [output-count](https://github.com/makenotion/lore/commit/bb1289f72fa81e665d15b74f2f618f030a084cdb) | Fail (−5) | Fail | Pass | Fail (−5) |
| [relation-merge](https://github.com/makenotion/lore/commit/44fee134214ca9fc31b3b7e06bb8b5dd38d197d4) | Fail | Fail | Fail | Fail |
| [staging-host](https://github.com/makenotion/lore/commit/d4471fb630a2ddde97c7bcb736789b71e6817af4) | Fail (−1) | Fail (−1) | Pass | Fail (−1) |
| [locked-union](https://github.com/makenotion/lore/commit/1a7484098f023563150dfc2b8f9a066f4a0f8f18) | Pass | Fail | Fail (−1) | Fail |
| [tool-error](https://github.com/makenotion/lore/commit/b73d9aa8c0d1e3b59b8aa521e1a2a2fad7db167d) | Fail | Fail | Fail | Fail |
| [review-window](https://github.com/makenotion/lore/commit/4b64f46ccca4eca1c34a751fc2472c7f0e456b74) | Fail | Fail | Pass | Fail |
| [wake-facts](https://github.com/makenotion/lore/commit/5343cbd495d4fa89979afb1b2c2df72afd1509ff) | Pass | Pass | Pass | Pass |
| [blocker-label](https://github.com/makenotion/lore/commit/4c1d1e4b85ced20fbe4905f624a66c961ecf4951) | Fail | Fail | Fail | Fail |
| [hybrid-pagination](https://github.com/makenotion/lore/commit/0ed79b84aee515fcee2e1d6139ab2645c7f72d22) | Pass | Pass | Pass | Pass |
| [review-filter](https://github.com/makenotion/lore/commit/588516da41fb1c9c32f3ad8a80f6936a6e8245ee) | Fail | Fail | Fail | Fail |
| [title-tombstone](https://github.com/makenotion/lore/commit/44c83f7c619279ba4579c9619da5916546f95b88) | Pass | Fail (−2) | Pass | Pass |
| [query-scope](https://github.com/makenotion/lore/commit/40de60e596d8919a2429fc94e060a59dc13e7d3c) | Fail | Fail | Fail | Fail |
| [entity-backfill](https://github.com/makenotion/lore/commit/45bb2f999314d2e1b649251136affbb5bd8f2aa9) | Fail | Fail | Pass | Fail |
| [task-buckets](https://github.com/makenotion/lore/commit/41367060148a79a1af6d0ade65e8831373104e5c) | — | — | — | — |
| [trust-advisory](https://github.com/makenotion/lore/commit/b39179b38804e8a07ee04e8e2bad203e37b25dda) | — | — | — | — |
| [fact-provenance](https://github.com/makenotion/lore/commit/32380702907382bfa451bd8cb4a543682787f5a6) | — | — | — | — |
| [harm-drift](https://github.com/makenotion/lore/commit/e1b348c1211b2b62878140fb675cf48e5bd2694a) | — | — | — | — |
| [as-of-recall](https://github.com/makenotion/lore/commit/edbd5ae49c1fb7d84e6b7a6089483cce19dcbb50) | — | — | — | — |
| [date-intent](https://github.com/makenotion/lore/commit/f8bd4fcc2eabec6cbebae4d4ad3085d95f857f50) | — | — | — | — |
| [task-reuse](https://github.com/makenotion/lore/commit/c4d1b8ce0282e690b71487b6ee5ddc0feea91bd3) | — | — | — | — |
| [invalidation-write](https://github.com/makenotion/lore/commit/4d665042b42df71306928a06e5a5713b6c12a65f) | — | — | — | — |

A minus count marks previously passing checks broken by a submitted expression. Dashes exclude an incomplete task uniformly across all four columns.

### Gemma 3 on all 24 tasks

The smaller installed model finished the full 96 trials without infrastructure errors. Every condition scored zero, so this run cannot distinguish the value of the notes. Of 96 replies, 57 failed expression syntax, four used unsupported constructs, 22 had no single usable submission and 13 were valid expressions with wrong behavior. The model never searched. Even an exploratory rescore removing a leading return keyword and trailing semicolon yielded only one success each in the unrelated and relevant conditions and none in the other two. The table retains the original scoring rules.

| Condition | Passed | Tasks with regressions | Newly broken checks | Total seconds | Input tokens | Output tokens |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| No memory | 0/24 | 18 | 78 | 30.5 | 3502 | 507 |
| Unrelated note | 0/24 | 16 | 71 | 39.2 | 4660 | 591 |
| Relevant note | 0/24 | 17 | 80 | 33.7 | 4660 | 502 |
| Optional Lore search | 0/24 | 20 | 89 | 35.3 | 4174 | 524 |

The pinned `gemma3:latest` digest was `a2af6cc3eb7fa8be8504abaf9b04e88f17a119ec3f04a3addf55f92841195f5a`. Syntax errors and unsupported expressions fail all checks in the scorer. Missing submissions fail the task and have no patch to grade for regressions. Reported regressions include invalid submissions and should not be interpreted as deployed defects.

### Local calibration and limits

The separate six-task pilot initially scored zero with both Qwen 3 4B and GPT-OSS when asking for JSON. Four GPT-OSS replies failed response parsing. The final single-expression protocol produced a 3/6 GPT-OSS baseline, 1/6 with Gemma 3 and 0/6 with Phi-3 Mini. Qwen exhausted the output budget on its first two plain-expression attempts and that pilot stopped early. The 50% GPT-OSS pilot did not transfer to the complete historical subset. Neither local run reached the 40–70% target on the historical tasks.

Each task reduces one real commit to a JavaScript return expression with 5–10 behavior checks. These fixtures isolate a decision from the original implementation. Every condition uses the same request and starter per task, and the two injected conditions exchange project notes of similar length. The notes were authored for the benchmark and stand in for reviewed memories. No human approved an imported note during this evaluation. None of these figures tests the entire path from PR extraction to autonomous use in a live vault.

All local runs used a loopback-only server with cloud features disabled. The trial order seed was 936 and generation used seed 42, temperature zero, 90 seconds and at most 768 generated tokens per task. Time and token totals include all model turns in each measured session. Local dollar cost was unavailable.
