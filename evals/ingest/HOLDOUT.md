# Independent extraction holdout

The revised local model recovered **2 of 6 decisions**, up from 1. It proposed a note for **1 of 6 routine or ambiguous PRs**, down from 2. The revised rules recovered 1 decision and produced the same false positive.

The [frozen holdout](holdout.json) contains 12 merged public Lore PRs from May 14–16, 2026. Six describe a durable choice, three are routine and three combine independent choices. The sample excludes [the original 20 cases](manifest.json) and [the cap demonstration](https://github.com/makenotion/lore/pull/936). An evaluator selected cases and wrote the expected evidence and abstention policy before running either revision. The evaluator shared only aggregate baseline results with the implementer before the revised extractor was frozen.

The pre-run manifest SHA-256 was `d8971272fff9ca1cc47a1086de9cc39c46a1c7bee6d8a02a95ffff4da9868f42`. The description hash covers the UTF-8 JSON pair `[title, body]`. The content hash covers the canonical source. No copied discussions are stored.

## Method

The comparison replayed the same in-memory evidence against each revision's read-only ingest path. GitHub supplied public descriptions, timestamps, IDs, reviews, comments and inline threads. The first-parent merge history supplied the merge SHA and changed paths, matched to the PR title and merge time. The replay replaced the GitHub transport and blocked vault access. Only packets passing the revision’s deterministic checks went to local Ollama. Model answers then passed through that revision’s citation and claim checks against the original packet. For the revised adapter, a local check confirmed that retaining only the cited excerpts produced byte-identical candidate pools to the full packet before sending the choices to Ollama. No real project was accessed and no notes were written.

A match requires a proposal that covers both the expected choice and the reason. Another proposal on a decision case is off target. Any proposal on a routine or ambiguous case is a false positive. A skip or review hold is an abstention. An output rejected by validation is an error and still counts as a miss on a decision case. The classifications are evaluator judgments, pending independent human review. This small, deliberately balanced sample does not measure downstream coding performance.

## Results

Both revisions used Node 22 and local `qwen3:4b` with digest `359d7dd4bcdab3d86b87d73ac27966f4dbb9f5efdfcc75d34a8764a09474fae7`. Baseline commit `9acd0e8` used `rules-v1` and `ollama-v2`. The frozen revision used `rules-v2` and `ollama-v3`. The full source digest matched for all twelve cases in each preflight. On two revised inputs the safety check withheld the source from the report, so a fresh CLI run cannot independently confirm those two hashes from its output.

| Revision and extractor | Full matches / 6 | Partial / 6 | Off target / 6 | False positives / 6 | Skips or holds / 12 | Errors / 12 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Baseline rules | 1 | 0 | 0 | 0 | 11 | 0 |
| Baseline Qwen | 1 | 0 | 1 | 2 | 3 | 5 |
| Revised rules | 1 | 1 | 0 | 1 | 9 | 0 |
| Revised Qwen | 2 | 1 | 0 | 1 | 8 | 0 |

The model stopped proposing notes for the two routine cases it previously flagged. Both revised paths proposed one narrow lock fix from a PR that contained multiple independent choices. The rules path gained no full matches and picked up one false positive.

The baseline made nine local model requests. The revised adapter processed nine eligible packets but sent only four chat requests because five packets had no candidate passages. Three cases in each revision stopped earlier. Local adapter times totaled 68.445 seconds for the baseline and 41.507 seconds for the revision. Model loading and concurrent requests varied, so these timings cannot establish a speedup.

| PR and subject | Baseline rules | Baseline Qwen | Revised rules | Revised Qwen |
| --- | --- | --- | --- | --- |
| [858](https://github.com/makenotion/lore/pull/858) MCP review dates | Skip | Error | Skip | Match |
| [802](https://github.com/makenotion/lore/pull/802) Shared query type | Skip | Error | Partial | Partial |
| [854](https://github.com/makenotion/lore/pull/854) Package test isolation | Hold | Hold | Skip | Skip |
| [659](https://github.com/makenotion/lore/pull/659) Transitive dependency ranges | Match | Match | Match | Match |
| [657](https://github.com/makenotion/lore/pull/657) Compatibility exports | Skip | Off target | Skip | Skip |
| [649](https://github.com/makenotion/lore/pull/649) Recovery instructions | Skip | Error | Skip | Skip |
| [660](https://github.com/makenotion/lore/pull/660) Independent lock policies | Skip | Error | False positive | False positive |
| [700](https://github.com/makenotion/lore/pull/700) Shared reads and writes | Hold | Hold | Sensitive | Sensitive |
| [653](https://github.com/makenotion/lore/pull/653) Two migration concerns | Skip | Error | Sensitive | Sensitive |
| [664](https://github.com/makenotion/lore/pull/664) Release bookkeeping | Skip | Skip | Skip | Skip |
| [770](https://github.com/makenotion/lore/pull/770) Document relocation | Skip | False positive | Skip | Skip |
| [801](https://github.com/makenotion/lore/pull/801) Test helper | Skip | False positive | Skip | Skip |

- **Match** requires both parts of the frozen expectation. On #858 the model identified UTC handling at the MCP boundary and preserving the default for omitted review dates. On #659 the SDK constraint explains why overrides were unnecessary.
- **Partial** on #802 identified the stale local type and the cost of hiding future options, but omitted the shared type that must replace it. No partial was counted as a match.
- **Off target** on #657 selected a testing decision and missed the compatibility guarantee.
- **False positive** on #660 captured how to treat a failed file metadata read so a vanished lock does not appear fresh. The same PR also changed ordering for competing autosaves and deferred a hard retry cap. The frozen rule calls for review when a PR makes multiple independent decisions. On #770 and #801 the baseline model promoted documentation movement and a test helper.
- **Skip** means `no_decision`. **Hold** means `conflicting_evidence`. **Sensitive** means `sensitive_source`. **Error** means `unsupported_claim`. The two sensitive skips give no evidence of the revised extractor’s ability to resolve ambiguity.

## Reproduce with fresh public reads

Build the checkout with Node 22, then run the following commands from its root. The model run requires the installed model and a local Ollama server with cloud features disabled.

```sh
node evals/ingest/quality.mjs --unseen
node evals/ingest/quality.mjs --unseen --model qwen3:4b
```

For the baseline, build `9acd0e8` in a separate checkout. Use the revised `evals/ingest/quality.mjs` and `evals/ingest/holdout.json` in that checkout with the baseline `dist/cli.js`. The original runner predates `--unseen`.

A full run can exceed GitHub’s anonymous read quota. Supply a public-read `GITHUB_TOKEN` in the environment or append `--pr 858` to run a single case. No project or write flags are used.

The runner checks hashes and flags proposals for review. Compare the linked source, choice and rationale against the frozen criterion before counting a match. Preserve validation errors in the denominator. A changed hash invalidates that comparison.
