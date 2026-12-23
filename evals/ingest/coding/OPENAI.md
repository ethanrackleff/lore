# Run the engineering memory benchmark with the OpenAI API

Use Node 22 from the Lore checkout. The API option runs only the coding benchmark. The GitHub importer stays local. The experiment transmits small authored JavaScript tasks and condition-specific fixture notes to the [Responses API](https://developers.openai.com/api/docs/guides/text). It sends no vault content, repository checkout, raw discussion, expected patch or hidden checks. The easier run reveals one reproduction in every arm.

## Preview without a key

```sh
cd ~/dev/lore
npm run --silent eval:memory -- --openai --example --dry-run
```

The default model is [GPT-5.4 mini](https://developers.openai.com/api/docs/models/gpt-5.4-mini) pinned to `gpt-5.4-mini-2026-03-17`, with low reasoning effort. The other supported snapshot is `--model gpt-5-mini-2025-08-07`. Each report records the model and the order seed. The API does not receive an Ollama seed or temperature. Every request disables storage of the response with `store: false`. The provider's [data controls](https://developers.openai.com/api/docs/guides/your-data) still apply.

## Connect once per terminal session

[Create a project API key](https://platform.openai.com/api-keys) or connect the [OpenAI Developers plugin](https://developers.openai.com/learn/developers-codex-plugin). Check project access and [API billing](https://developers.openai.com/api/docs/quickstart) before running. ChatGPT subscriptions and API usage have separate billing. Keep the key out of Git, command arguments and chat.

If `OPENAI_API_KEY` is already set, skip the following step. Otherwise run this line in Bash or Zsh, paste the key at the hidden prompt and press Return.

```sh
printf 'OpenAI project key (hidden) '; read -rs OPENAI_API_KEY && export OPENAI_API_KEY; printf '\n'
```

## Start with six tasks

The pilot makes up to six billable requests with no notes. Run each command separately so you can inspect the result before starting the next stage.

```sh
mkdir -p evals/results
npm run --silent eval:memory -- --openai --pilot > evals/results/openai-pilot.json
node -p 'require("./evals/results/openai-pilot.json").summary'
```

## Run the 24 tasks

The easier follow-up includes one failing example in all four conditions. Each task has the same starter and the same tests in every condition. A full run uses 96 sessions and at most 120 requests, including up to 24 optional search follow-ups. The ceiling is 73,728 generated tokens, plus input tokens. Wall time and measured token counts appear in the report.

```sh
npm run --silent eval:memory -- --openai --example > evals/results/openai-example.json
node evals/ingest/coding/audit.mjs evals/results/openai-example.json
node -p 'require("./evals/results/openai-example.json").summary'
```

For the original all-hidden comparison, omit `--example` and use a different output filename. Compare conditions within one model and one difficulty. Keep results separate from the earlier local runs.

The CLI stops making further requests after a provider error. Check the diagnostic and billing settings before retrying. Recovery preserves all scored answers and replays only infrastructure failures using the same provider, model and task definitions.

```sh
npm run --silent eval:memory -- --openai --retry evals/results/openai-example.json > evals/results/openai-recovered.json
node evals/ingest/coding/audit.mjs evals/results/openai-recovered.json
unset OPENAI_API_KEY
```

Progress goes to stderr and reports go to stdout. Use a new output path for each run so earlier evidence remains intact. The audit verifies the recorded assignments, expressions, check results and paired comparisons offline. It cannot independently attest to provider usage or the meaning of a note.
