# How we tested regression detection

The [results](README.md) compare five ways to check a patch. The first is the selected upstream test suite. The other four are direct review and executable test generation, each with or without retrieved history.

## Sample and separation of roles

The [manifest](cases.json) has 15 Click and 15 Jinja reports. They include fixes and feature requests with closed GitHub issues, a linked maintainer change, and reproducible Python tests. The first five from each repository formed the pilot. The other 20 formed the extension. We chose 15 reports with a potentially relevant prior decision and 15 ordinary cases. This is a curated sample. It cannot estimate the fraction of ordinary work that needs project history.

Curators matched reports to commits and selected relevant source lines with access to the answers. An independent test writer saw only the report, the chosen pre-fix excerpt and optionally up to three earlier decisions. It could propose a compatibility assertion or abstain. The excerpt helps locate the change. The model could know public code from training. Some revisions are adjacent commits, so outcomes may be correlated even across issues.

We captured the 39 accepted Click summaries from the live vault and 25 [source-verified Jinja drafts](jinja-history.json) stored as proposals. The Jinja drafts were included in the offline experiment only. Normal Lore search continues to exclude them. The public [inventory order](order.json) and source manifests reproduce the frozen inputs without access to Notion. The runner checks commit timestamps, Git ancestry and Jinja evidence quotes. It uses the report alone with the existing lexical search and merge logic. Each decision must predate the issue and be an ancestor of the checkout. The designated prior is an evaluation label, never forced into the prompt. Results reflect this particular ranking policy and inventory order.

## What counts as a regression

1. Run the same upstream modules from the maintainer revision against the original and merged code. Require identical test identifiers and skips, a failing original and a green reference. Use Python hash seed zero. Test modules vary by report. A green result does not establish correctness for the whole project.
2. Freeze three generated checks per condition for each report before requesting faulty patches in that wave. No check writer sees an answer patch, witness, expected label or upstream test. We record prompt hashes, require matching check assignments before preparing later requests, and audit call order in the spending ledger.
3. Give a separate candidate author the report, original excerpt, reference diff and fixed excerpt. Ask for a plausible faulty variation plus an executable witness. The author receives neither retrieved history nor the generated checks. Allow three attempts. The witness must run and pass on the original and reference and fail by assertion or runtime exception on the variant. The witness and variant come from the same author. The independent evidence is execution against both controls and a separate review of the behavior. A witness demonstrates a difference, which may be incidental.
4. Keep the first verified variant passing upstream. If none survives, keep the first verified one caught upstream. Keep reports with no verified variant in the reference and coverage denominators. Since selection favors survivors, the proportion that passes upstream is a design outcome. It cannot estimate the natural miss rate of existing tests.
5. Render both patch types with the same diff formatter and remove identifying labels. Review one patch per independent request in shuffled order, with three attempts per condition. The reviewers see the source, report and diff and optionally the same retrieved history. They never see the witness. Two separate AI evaluators judge each warning on a faulty patch against the underlying defect, blind to the history assignment. We require a specific matching mechanism. An unrelated warning earns no detection credit.

For generated checks, first require an executed assertion and a pass on the original code. Count failures on the reference as false alarms and withhold detection credit. A check that also passes the reference can earn detection credit by failing on the seeded variant. Invalid, restricted, timed-out and incomplete outputs earn zero. For direct review, an explicit warning on the reference counts as a false alarm. This is an operational definition. A maintainer patch can have legitimate problems too.

The main comparison pairs attempts within each issue on verified variants that pass upstream. We resample issues 10,000 times with seed 936. The three attempts measure within-issue variability. The intervals describe these curated cases and can be optimistic when issues share code. We also report the number of distinct issues with at least one detection and repeat the analysis on [examples judged to reflect a supported behavior](contract-audit.json).

## Changes made during the run

- We rejected generated probes that inspect package source or replace the import system. The child process blocks launching external programs and connecting to network services. Generated Python requires static safety review and an external restricted environment. The syntax scan and Python hooks alone cannot safely sandbox arbitrary code.
- During the extension, the candidate author proposed changing lowercase behavior in a task about the items filter. Before scoring that batch we required overlap with the reference change in at least one top-level function, class or module scope. All three attempts for Jinja #1561 missed this check. Reapplying the rule to the pilot preserved every selected patch.
- We distinguished runtime exceptions inside a probe from infrastructure errors. This changed one pilot diagnostic label for a script already failing on the original checkout. Regrading left the pilot results unchanged.

## Reproduce without a hosted request

To recompute the comparisons, intervals and sensitivity checks from the public issue counts, run the following command with Python 3.12. It needs no account, model, external packages or repository clones.

```sh
python3.12 -B evals/ingest/review/report.py evals/ingest/review/results.json
```

Use the Lore checkout with its Node dependencies installed. Use a restricted disposable environment. The two public clones need complete history. Python 3.12 and the following dependencies were used for grading.

```sh
b=evals/ingest/review
work=$(mktemp -d)
click="$work/click"
jinja="$work/jinja"
f="$work/replay"
mkdir -p "$f"
git clone --no-checkout https://github.com/pallets/click.git "$click"
git clone --no-checkout https://github.com/pallets/jinja.git "$jinja"
python3.12 -m venv "$work/env"
py="$work/env/bin/python"
"$py" -m pip install --only-binary=:all: pytest==8.4.2 MarkupSafe==3.0.3 trio==0.30.0 pytest-timeout==2.4.0
review_plan() {
  node_modules/.bin/vite-node --script "$b/plan.mjs" "$click" "$jinja" "$f" "$@"
}
review_plan public-inventory
review_plan freeze
"$py" -B "$b/controls.py" "$click" "$jinja" "$f"
review_plan check pilot
review_plan check extension
"$py" -B -m unittest discover -s "$b" -p 'test_*.py'
node_modules/.bin/vitest run "$b"
```

The input digest must match the one in [the scorecard](results.json). The public scorecard contains counts, fingerprints and aggregate usage. Local raw outputs and the journal stay outside Git. Replaying the model responses requires the original ignored artifacts. A new generation will vary.

With the original study folder in place these commands audit both waves and regenerate the comparison offline.

```sh
f=evals/results/review
node_modules/.bin/vite-node --script "$b/audit.mjs" "$click" "$jinja" "$f" pilot extension
"$py" -B "$b/report.py" "$f"
```

The hosted runner uses the existing credential loader, no tools, no provider-side response storage and GPT-5.4 with low reasoning effort. It limits tests to 2,048 output tokens, variant proposals to 2,600 and reviews to 1,536. It verifies a plan digest before sending requests. An exclusive lock protects a separate $25 journal under the ignored review directory. Each request reserves a conservative bound before sending. Only validated token usage reduces a reservation, and uncertain requests retain the full amount. Keep the directory and journal in place across restarts. The guard applies to this checkout and study only.
