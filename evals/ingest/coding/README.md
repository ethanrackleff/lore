# Does engineering memory improve a coding fix?

This experiment measures one return-expression repair at a time. The 24 repairs in [recent.mjs](recent.mjs) and [history.mjs](history.mjs) are independent reductions of decisions from 24 distinct commits in [Lore](https://github.com/makenotion/lore). Each full commit ID identifies the corresponding source and tests. The short notes are authored for this benchmark and represent reviewed knowledge in an isolated fixture. No approval or live vault is implied.

## Protocol

1. Use six separate calibration tasks with no notes to check model and prompt suitability. Aim for roughly 40–70% correct. Report every model tried and keep all 24 historical tasks regardless of their results.
2. Freeze tasks, checks, notes and [off-topic pairings](tasks.mjs). A starter must pass some checks and fail others, and the reference must pass all checks. Run every task once per condition in a fresh request. Order the four conditions per task by a seeded shuffle. Hold model digest, generation seed, temperature, request, starter function, test suite and total output budget fixed.
3. The primary comparison is automatic injection of the relevant note versus injection of an unrelated note. Both conditions present the same set of 24 notes exactly once, with the same field names and prompt. The unrelated pairings exchange notes on different topics of similar length. The no-memory condition omits the note entirely.
4. The exploratory optional condition lets the model either submit directly or issue one keyword search. It uses Lore's query planner, keyword evaluation ranker and reciprocal-rank fusion on the same fixture notes. The best matching note is returned in the follow-up, if any. Record the model's query and the returned ID separately. A return does not establish that the model used the note. There is no Notion traffic.
5. Score a success only when the replacement passes every hidden input. Distinguish previously passing inputs broken by the submission from whole tasks lost against a paired control. Invalid answers and exhausted generation budgets fail the task. Infrastructure failures are reported separately and excluded from paired comparisons. Use a two-sided exact sign test on discordant task pairs. Treat comparisons beyond the primary one as exploratory.

The agent sees only the request, the starter function and condition-specific context. It cannot read the checkout, inspect tests or execute commands. The scorer parses a bounded JavaScript expression and interprets a whitelist of primitive operations. It never evaluates generated source as a program. The agent has 90 seconds and 768 generated tokens in total, including any retrieval request. Time covers the session, retrieval and grading. Provider token counts cover every model turn. A missing count makes the condition total unknown. Local dollar cost is unavailable.

## Run with the OpenAI API

Follow the [OpenAI setup guide](OPENAI.md) for the six-task pilot and the full comparison. Use `npm run --silent eval:memory -- --openai --example --dry-run` for a free request and token preview. Hosted runs pin a model snapshot and reasoning effort. The temperature and generation seed in the local protocol apply to Ollama only.

## Run with Ollama

Use `--gpu-layers N` to request a particular GPU layer count with memory mapping if the local runtime supports it. Record any changes to hardware settings alongside timing results. Use Node 22 with dependencies installed and an installed local Ollama model with cloud access disabled as described in the [operator guide](../../../docs/ingest.md). These commands save local run artifacts outside version control.

```sh
mkdir -p evals/results
npm test -- evals/ingest
node evals/ingest/coding/calibrate.mjs gpt-oss > evals/results/pilot.json
node_modules/.bin/vite-node evals/ingest/coding/benchmark.mjs --model gpt-oss --seed 936 > evals/results/coding.json
```

If the standard historical baseline falls below 40%, repeat the full experiment with the same tasks and add `--example` to the benchmark command. This uniform debugging aid shows every condition the first input on which its starter fails and the expected return value. All other cases stay hidden. The score still requires every test to pass. Keep both reports, identify the follow-up as an easier replication and avoid pooling them.

Verify order, hashes, condition assignments, submissions, hidden test outcomes, timing and token fields, totals and paired comparisons offline. If infrastructure failed, save a separate recovery report. Recovery checks the original digest and preserves every scored answer, including invalid and incorrect responses.

```sh
node evals/ingest/coding/audit.mjs evals/results/coding.json
node_modules/.bin/vite-node evals/ingest/coding/benchmark.mjs --retry evals/results/coding.json > evals/results/recovered.json
node evals/ingest/coding/audit.mjs evals/results/recovered.json
```

The benchmark writes a JSON report to stdout and individual rows to stderr. Check the pinned digest and hashes, inspect errors, and review failed input indices against the corresponding tests before interpreting a difference. A single pass on small policy repairs cannot estimate the effect on full-repository changes or automatically extracted memories.
