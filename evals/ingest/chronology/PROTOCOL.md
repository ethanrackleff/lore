# Chronological replay protocol

## What the comparison measures

Can a test written from a past decision catch a later, real regression that a project's existing suite missed? The historical source is fixed before generating anything. There are no future issue descriptions, future tests, candidate patches or synthetic defects in the requests. A retrospective study cannot exclude a model's prior knowledge of public code. The historical summaries were curated later and may reflect hindsight.

[targets.json](targets.json) pins Click 8.1.7 and Jinja 3.0.0. To qualify, a decision's source must be an ancestor of the release with a commit timestamp no later than the cutoff. The public inventory reproduces the captured Notion input. The 26 accepted Click decisions and 25 experimental Jinja proposals exhaust the eligible records in that inventory. The latter remain outside normal recall. We mapped each earlier decision to a symbol in its historical source. Each pair sees that same symbol and excerpt. This lets both groups benefit from location selection and tests the contribution of the decision text once the code area is known.

Each condition gets three independent requests per decision. They target a typical input, an edge case and an interaction. All use the same GPT-5.4 snapshot, low reasoning effort, 1,800 output tokens, no tools and no provider-side response storage. Each request contains only public material. Only the history condition receives the decision text. The shuffled plan and its amendment were recorded in Notion before any release replay. Twelve initial requests returned no usable answers. A uniform JSON output reminder was added to the input in both groups. The earlier reservations remain held.

## Lock and replay

1. Screen outputs statically. Reject risky operations, incomplete scripts and invalid submissions. In particular, Click editor helpers can start programs and package loaders can inspect local files. The conservative name filter also rejects some harmless calls. Keep all assignments in the denominator.
2. Run each admitted script in a fresh Python process with isolated source files, an explicit environment, a timeout, Python audit hooks and instrumentation that verifies that an assertion ran. Require two passes on the cutoff. Record the digest of the exact selected suite before looking at later behavior. Preserve identical tests under their original IDs. Do not repair tests after seeing later releases.
3. Run that suite again on the cutoff and each subsequent stable numeric release tag descended from it in the captured repository. Run each release's own tests on its matching source. Track skips, expected failures and environment incompatibilities. The benchmark uses the repository test suite at each release, which can differ from a maintainer's actual CI matrix.
4. For a new failure, inspect the relevant change and confirm behavior on adjacent revisions. Separate intentional API changes, invalid assumptions, environment problems and unresolved differences. Require evidence that a released version broke supported behavior, and connect a later correction or maintainer confirmation before crediting a caught regression. Count a distinct underlying bug once even if multiple assignments or versions expose it.
5. The experimental unit is a decision for test coverage and a distinct regression for practical benefit. Repeated attempts are correlated. We can measure incremental detections, not recall over all possible bugs. This experiment does not enumerate every post-cutoff defect.

Generated programs require independent review and a restricted disposable environment. Python filtering and audit hooks alone cannot contain malicious code. The locked suite is research data. Nothing installs these tests in upstream projects.

## Run a single decision without an API key

Use a local clone containing the public release tags. Use Python 3.12 with MarkupSafe 3.0.3 installed. From Lore's repository root, set `jinja` to the clone path. The first command should pass. The second should exit with status 1 and identify the assertion that changed. Omit both filters to run the whole frozen suite for a project. For Click use `click` as the first argument and provide the Click clone and revision.

```sh
b=evals/ingest/chronology
python3.12 -B "$b/check.py" jinja "$jinja" 3.0.3 --arm history --decision 1086
python3.12 -B "$b/check.py" jinja "$jinja" 3.1.0 --arm history --decision 1086
```

## Reproduce the release and commit comparisons

Use complete [Click](https://github.com/pallets/click) and [Jinja](https://github.com/pallets/jinja) Git clones, pointed to by `click` and `jinja`. The original snapshot contained Click tags through 8.5.1 and Jinja through 3.1.6. The replay discovers stable descendant tags, so clones with newer tags can extend those results. Each release has a pinned commit in [results.json](results.json). Use a new output directory per experiment.

Set `py` and `py39` to the Python executables of two disposable environments. The original runs used Python 3.12.0 for generated tests and the Click controls, Python 3.9.6 for Jinja's upstream suite, and pytest 8.4.2, MarkupSafe 3.0.3, trio 0.30.0 and pytest-timeout 2.4.0 in each environment. The Jinja cutoff had 92 event-loop warnings treated as errors and a traceback assertion failure under Python 3.12. All 817 passed on 3.9. For two Click releases whose tests read installed package metadata, the control harness creates a temporary metadata record using the name and version in that checkout's pyproject.toml.

```sh
b=evals/ingest/chronology
out=$(mktemp -d)
suite="$b/suite.json"
hash=21f2de6ecf9129c25a8068111ee42edea72fde487360109595b19d48b8e70abf
"$py" -B "$b/replay.py" replay "$click" "$jinja" "$suite" "$hash" "$out/releases"
"$py" -B "$b/replay.py" baseline "$click" "$jinja" "$suite" "$hash" "$out/controls-final" --jinja-python "$py39"
"$py" -B "$b/trace.py" "$click" "$jinja" "$suite" "$hash" "$out/releases" "$b/changes.json" "$out/traces.json"
"$py" -B "$b/controls.py" "$click" "$suite" "$hash" "$out/boundaries.json"
"$py" -B "$b/report.py" "$click" "$jinja" "$suite" "$hash" "$out" "$out/report.json"
"$py" -B -m unittest discover -s "$b" -p 'test_*.py'
```

The report rejects a missing control, an unexpected cutoff hash, a failed upstream run or a newly failing assignment outside the traced changes. Review any extra failures before adding a cause. To recreate only the prompts, use the repository's Node dependencies and the public inventory. This never sends requests.

```sh
node_modules/.bin/vite-node --script evals/ingest/review/plan.mjs "$click" "$jinja" "$out" public-inventory
"$py" -B "$b/generate.py" "$click" "$jinja" "$out/inventory.json" "$out/requests.json"
```

The request digest must match `suite.json` under `audit.plan`. With original ignored receipts and checkpoints available, `node evals/ingest/chronology/audit.mjs evals/results/chronology` checks every prompt, reservation and recorded token charge against the same $25 journal. The first 1,128 events are pinned to the prior study. Leave the local journal and all reservations in place across restarts. The earlier $20 study is separate. Raw answers and credentials are unnecessary for replay.
