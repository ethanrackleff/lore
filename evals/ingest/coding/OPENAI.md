# Run the engineering memory benchmark with the OpenAI API

Use Node 22 from the Lore checkout. The API option runs only the coding benchmark. The GitHub importer stays local. The experiment transmits small authored JavaScript tasks and condition-specific fixture notes to the [Responses API](https://developers.openai.com/api/docs/guides/text). It sends no vault content, repository checkout, raw discussion, expected patch or hidden checks. The easier run reveals one reproduction in every arm.

## Preview without a key

```sh
cd ~/dev/lore
npm run --silent eval:memory -- --openai --dry-run
```

The default model is [GPT-5.4 mini](https://developers.openai.com/api/docs/models/gpt-5.4-mini) pinned to `gpt-5.4-mini-2026-03-17`, with low reasoning effort. The auditor also recognizes reports from [GPT-5 mini](https://developers.openai.com/api/docs/models/gpt-5-mini). Each report records the model and the order seed. The API does not receive an Ollama seed or temperature. Every request disables storage of the response with `store: false`. The provider's [data controls](https://developers.openai.com/api/docs/guides/your-data) still apply.

## Connect the benchmark

[Create a project API key](https://platform.openai.com/api-keys) or connect the [OpenAI Developers plugin](https://developers.openai.com/learn/developers-codex-plugin). Check project access and [API billing](https://developers.openai.com/api/docs/quickstart) before running. ChatGPT subscriptions and API usage have separate billing. Keep the key out of Git, command arguments and chat.

The hosted benchmark reads `OPENAI_API_KEY` from the environment first, then from the Git-ignored `.env.local` at the checkout root. The plugin can save it there. Dry runs and local models need no API key. If neither source is configured, you can set a temporary key for this session at a hidden prompt in Bash or Zsh.

```sh
printf 'OpenAI project key (hidden) '; read -rs OPENAI_API_KEY && export OPENAI_API_KEY; printf '\n'
```

## Shared spending limit

All hosted coding runs in one checkout share a $20 safety limit. One cent is set aside for setup. Before each API request the expression benchmark reserves one cent in `evals/.openai-budget`, including search follow-ups, failed requests and retries. The [Click replay](../replay/README.md) reserves three cents for each larger request, limited to 8,192 UTF-8 input bytes and 1,536 output tokens. Each ledger line represents one reserved cent. It persists across runs and is independent of report files. Keep it in place. A missing file starts a fresh budget. Other checkouts and programs have separate usage.

The runner rejects prompts over 1,536 UTF-8 bytes and caps each session at 768 output tokens. At [GPT-5.4 mini standard rates](https://developers.openai.com/api/docs/models/gpt-5.4-mini), even 2,048 input tokens and 768 output tokens cost about $0.005. The reservation is deliberately conservative. It is independent of credit balances and is not an account-wide provider limit. Recheck rates and bounds before changing models or prompt sizes.

The [expanded Click study](../replay/EXPANDED.md#budget-reconciliation) documents the authorized reconciliation of 300 format requests. The [paired experiment](../replay/CONTRAST.md#budget) documents a second reconciliation of 171 distinct requests from the 24-issue study. Both retain original ledgers and receipts locally. The guard continues to reserve the full allowance for new requests. Past reservations with unknown usage remain in place.

## Start with six tasks

The pilot makes up to six billable requests with no notes. Three or four passes meet the 40–70% calibration target. Check for provider errors before interpreting the score.

```sh
mkdir -p evals/results
npm run --silent eval:memory -- --openai --pilot > evals/results/openai-pilot.json
node -p 'require("./evals/results/openai-pilot.json").summary'
```

## Run the 24 tasks

The standard comparison keeps every check hidden. Each task has the same starter and the same tests in every condition. A full run uses 96 sessions and at most 120 requests, including up to 24 optional search follow-ups. The ceiling is 73,728 generated tokens, plus input tokens. Wall time and measured token counts appear in the report.

```sh
npm run --silent eval:memory -- --openai > evals/results/openai-historical.json
node evals/ingest/coding/audit.mjs evals/results/openai-historical.json
node -p 'require("./evals/results/openai-historical.json").summary'
```

If the historical baseline falls below 40%, an easier follow-up with `--example` shows one failing case per task to every condition. Give it a different output filename. Compare conditions within one model and one difficulty. Keep results separate from the earlier local runs.

The CLI stops making further requests after a provider error. Check the diagnostic and billing settings before retrying. Recovery preserves all scored answers and replays only infrastructure failures using the same provider, model and task definitions.

```sh
npm run --silent eval:memory -- --openai --retry evals/results/openai-historical.json > evals/results/openai-recovered.json
node evals/ingest/coding/audit.mjs evals/results/openai-recovered.json
unset OPENAI_API_KEY
```

Progress goes to stderr and reports go to stdout. Use a new output path for each run so earlier evidence remains intact. The audit verifies the recorded assignments, expressions, check results and paired comparisons offline. It cannot independently attest to provider usage or the meaning of a note.

## Compare automatic extraction with authored notes

The separate PR comparison uses the same 24 historical tasks and hidden checks. The collector reads the 24 public PRs listed in [pr-sources.json](pr-sources.json) using the GitHub importer. Set a public-read `GITHUB_TOKEN` in the environment for the full collection because the request count exceeds GitHub's anonymous allowance. No Notion access is required. The collection step does not call a model. If the source or extractor output has changed, the frozen comparison stops.

```sh
mkdir -p evals/results
node_modules/.bin/vite-node evals/ingest/coding/collect-pr-notes.mjs > evals/results/pr-candidates.json
node evals/ingest/coding/pr-comparison.mjs --candidates evals/results/pr-candidates.json
```

The second command previews the request count offline. Inspect the validated candidates before selecting the hosted run. The model receives only each selected public title, choice and reason in the same note format as the authored control. Source links, citations, raw discussions and vault data stay local. The experiment neither approves nor publishes candidates.

```sh
node evals/ingest/coding/pr-comparison.mjs --candidates evals/results/pr-candidates.json --openai > evals/results/pr-comparison.json
node evals/ingest/coding/pr-comparison.mjs --candidates evals/results/pr-candidates.json --audit evals/results/pr-comparison.json
```

The hosted command uses the shared spending limit. It runs one fresh unaided and one authored request per task, plus an extracted-note request wherever a candidate exists. On abstentions the automatic workflow reuses the unaided outcome. The audit runs offline. It checks the note and source hashes, prompt assignments and hidden test grades, then recomputes both the full comparison and the subset where extraction produced a note. Compare the two workflows on all tasks first to avoid selecting only successful extractions.
