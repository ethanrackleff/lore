# Engineering memory evaluation

Run these checks from a built checkout using Node 22. The harness never writes a vault. Save run output under the ignored `evals/results/` directory. See [the measured development outcomes](OBSERVATIONS.md). Use [the result template](RESULTS.md) to separate extraction quality from downstream behavior.

## Coding performance

For hosted runs, see [OpenAI setup and usage](coding/OPENAI.md). The [24-task benchmark](coding/README.md) compares no note, an automatically injected unrelated note, the relevant note and optional Lore search. It measures hidden-check success, newly broken behavior, paired gains and losses, timing and tokens. See [the controlled experiment](coding/RESULTS.md) for the measured effects and limitations. The original six-task experiment remains reproducible below.

## A. Candidate quality

The [frozen manifest](manifest.json) has ten explicit engineering decisions, five routine edits and five ambiguous or reversed proposals. Labels and evidence expectations were set from public PRs before previewing extractor output. The development example, [#936](https://github.com/makenotion/lore/pull/936), is excluded. Later reversals are evaluator context only. An importer reading a single PR cannot see later PRs.

Each row pins the PR and update timestamps, merge commit, SHA-256 of the UTF-8 JSON pair `[title, body]`, and the importer's canonical content hash. The initial freeze used the GitHub API for IDs and discussion metadata, the first-parent merge diff for paths, and the same canonicalizer as the CLI. No raw discussions are included. A changed source invalidates the comparison. Review it separately before updating a baseline.

```sh
node evals/ingest/quality.mjs --pr 953
node evals/ingest/quality.mjs > evals/results/ingest-rules.json
node evals/ingest/quality.mjs --model "$LOCAL_MODEL" > evals/results/ingest-model.json
```

Add `--unseen` to use the [12-case holdout](holdout.json) in place of the original manifest. Its labels were frozen before baseline or revised extraction. Compare the [development replay](ACCURACY.md) with [held-out results](HOLDOUT.md). The two sets serve different purposes, so report them separately.

Each invocation runs a fresh read-only CLI preview for each selected case. A full sweep exceeds GitHub's anonymous hourly budget. Use a narrowly scoped public-read `GITHUB_TOKEN` in the environment or run individual cases across multiple rate windows. Operational errors stop the sweep. Invalid model output is recorded per case. Inspect incomplete runs before comparing totals. Sensitive cases with no returned source are reported separately as unverified abstentions.

For each proposal, rerun the individual preview for the exact excerpts. Open every returned link and verify the cited text, adopted choice, rationale and relevance. Only a human-confirmed match counts toward the model target of 7/10 decisions. Any proposal among the ten other cases is a false positive. Record every abstention, hold and error. Compare rules separately. Use the ingest lifecycle tests for replay and changed-source suppression, since dry runs cannot measure writes.

## B. Maintenance behavior

```sh
node evals/ingest/maintenance.mjs --seed 936
node evals/ingest/maintenance.mjs --seed 936 --model "$LOCAL_MODEL" > evals/results/ingest-maintenance.json
```

Both commands use simulated read-only Lore tools. The first is a scripted harness check that combines equivalent rules. The second uses a local Ollama model with cloud disabled and a pinned model digest. Neither measures real vault retrieval. Omitting the seed generates one and records it in the result.

Each of the six independently written tasks starts with a fresh in-memory `policy.json` and empty conversation. The source is a first-match decision table. The agent must reduce its size without changing behavior. The verifier checks all eight input combinations, including the empty search and JSON edge cases. Only data edits are accepted. The agent has no shell, original discussion, expected patch, test code or autosave. Each run records its file and prompt hashes, available actions, budget, elapsed time and whether a note surfaced or was opened. Cost is null when unknown.

The seeded order varies the three conditions within each task. Both vault conditions offer the same list and open operations. Only the simulated approved condition contains the task's reviewed example. Compare each paired task against the empty vault and no vault separately. A gain requires a failed control and a passing note condition. A regression is the reverse. Keep harness errors unscored. Six examples do not establish a general lift.

The cap case links the [review](https://github.com/makenotion/lore/pull/936#pullrequestreview-4391043835) and [follow-up](https://github.com/makenotion/lore/pull/936#issuecomment-4577381094). Its demo reports the synthetic proposal, simulated approval, retrieval trace and each test result. The proposal is a hand-authored fixture independent of any live extraction outcome.
