# Preventing mistakes with a test derived from a past fix

[Recorded results](README.md) · [attrs decisions](attrs.json) · [more-itertools decisions](more.json)

## What was held back

We used attrs 21.4.0 and more-itertools 8.12.0. Two independent curators worked only in the ancestry of these releases. Each chose twelve changes to existing APIs with a source commit, specific decision, rationale and short supporting quote. They selected these examples for testable behavior. This is not a random sample or an evaluation of automatic extraction. Research drafts in Notion stayed outside normal Lore search. The public evidence files reproduce the inputs.

We selected the API to test before assigning conditions. Every group benefits from knowing where to look. The following comparisons isolate the added value of the prior decision's text and the test-writing instruction. We did not give the writer an earlier patch, historical test, later issue, solution, release notes or failure feedback. Source excerpts, public API names, model settings and the three assignments match within a decision. Memorization of public software during training remains possible.

| Condition | Information                  | Test instruction                                    |
| --------- | ---------------------------- | --------------------------------------------------- |
| plain     | Historical code              | Write a regression test                             |
| memory    | Same code and prior decision | Write a regression test                             |
| behavior  | Historical code              | State a rule, predict a mistake and contrast inputs |
| both      | Same code and prior decision | State a rule, predict a mistake and contrast inputs |

Each condition has three calls per decision, covering a typical input, a boundary and an interaction. The 288 fresh assignments and 72 diagnostic Click assignments were shuffled together. Click covers six previously studied source decisions related to four known bugs. Keep those diagnostics separate. The fixed plan used GPT-5.4 with low reasoning effort and a 1,300-token output limit. Tools and provider-side response storage were disabled. [plan.py](plan.py) contains the exact instructions. [audit.mjs](audit.mjs) checks each recorded request and receipt against the common spending guard.

## Two different outcomes

**Recurrence of the original mistake.** Screen every proposed program before execution. Admit only scripts that actually run an assertion and pass twice in fresh processes at the cutoff. Then run each one on the first parent of its own historical change and on that change. A failure followed by a pass earns provisional credit. Check that it exercised the recorded behavior. A missing symbol or unrelated failure does not demonstrate a useful test. Aggregate at the decision level. Three tests for one fix cannot become three separate fixes.

**Future prevention.** Freeze every admitted script before inspecting subsequent repository behavior. Replay unchanged tests on stable releases descended from the cutoff. Compare the repository's tests on matching code, trace new failures, and look for independent confirmation from a repair or maintainer record. Count distinct bugs, not repeated failures. Separately check a sample of real bug fixes selected without the generated outputs. This cannot estimate recall over all shipped bugs. Only the second outcome can support a claim about a new mistake.

The original source and the retrospective test writer are independent, but a source summary may identify exactly the case an engineer fixed. The historical result is a test of preserving knowledge. Rewriting a test already in the original suite may add no new coverage.

## Run the checks locally

Use a disposable environment with Python 3.12, typing-extensions 4.16.0 and six 1.16.0. The historical projects need full Git clones with their release tags. Set the shell variables below to your local executables and repositories. The test commands run local revision contents. Run only reviewed source and tests in a restricted environment. The import screen, Python hooks and timeouts are safeguards, not an operating-system security boundary.

```sh
b=evals/ingest/prevention
py=python3.12
attrs=/path/to/attrs
more=/path/to/more-itertools
click=/path/to/click
"$py" -B -m unittest discover -s "$b" -p 'test_*.py'
"$py" -B "$b/guard.py" attrs "$attrs" 21.4.0
"$py" -B "$b/guard.py" more "$more" v8.12.0
"$py" -B "$b/guard.py" more "$more" v11.2.1 --decision 509
```

The last command intentionally demonstrates a detected behavior change and exits with status 1. The runner selects the first credited test by attempt number for each decision. Use `--all-verified` for all credited tests and `--arm plain`, `--arm memory`, `--arm behavior` or `--arm both` to choose a condition. A failure warrants inspection. For Click, [the standalone example](examples/click_paired_flag.py) runs against the Click version installed in the active environment. The trace command below exercises the original and later changes without installing historical packages.

## Reproduce the evidence

The locked digest is the one recorded in Notion before reading later results. The byte-exact [suite](suite.json) is excluded from autoformatting. It contains public test programs, decision-source fingerprints, admissions and costs. The scripts require no credentials or hosted calls for replay.

```sh
out=$(mktemp -d)
suite="$b/suite.json"
hash=6f1e897f9d894a784b167fd4efae8bce099f24531083d95c6c1500f8d3875196
"$py" -B "$b/study.py" history "$attrs" "$more" "$click" "$suite" "$hash" "$out/history.json"
"$py" -B "$b/study.py" replay "$attrs" "$more" "$click" "$suite" "$hash" "$out/releases"
"$py" -B "$b/trace.py" "$attrs" "$more" "$click" "$suite" "$hash" "$out/trace.json"
```

The original controls used Python 3.9.6 for attrs and more-itertools through 10.8.0. The latter required Python 3.12.0 for 11.x. Use a Python 3.9 environment with pytest 7.4.4, hypothesis 6.35.0, six 1.16.0, cloudpickle 2.0.0, pympler 1.0.1, zope.interface 6.4 and tomli. The attrs harness derives metadata from the tag and pyproject.toml. Using only name and version originally caused ten missing metadata checks to fail on each of 23.1.0 and 23.2.0. Both suites passed when run with the archived project metadata. Static typing tools are excluded. The Click controls reuse [matching release results](../chronology/results.json). Set `py39` to the Python 3.9 executable.

```sh
"$py39" -B "$b/baseline.py" attrs "$attrs" "$suite" "$hash" "$out/original"
"$py39" -B "$b/baseline.py" more "$more" "$suite" "$hash" "$out/original"
"$py" -B "$b/baseline.py" more "$more" "$suite" "$hash" "$out/original"
"$py" -B "$b/report.py" "$attrs" "$more" "$click" "$suite" "$hash" "$out" "$out/report.json"
```

The control runner retains only completed runs and reports collection failures. The second more-itertools invocation fills missing 11.x releases. Release discovery includes stable descendant tags through the clone's latest release. The study ended at attrs 26.1.0, more-itertools 11.2.1 and Click 8.5.1. The report checks that failures match traced assignments. Extra tags or interpreter differences may need separate analysis.

To reconstruct the public requests offline, use the repository's Node dependencies and the earlier public Click inventory. The two fresh history files also contain the exact code or test evidence, which is checked against the historical commits.

```sh
node_modules/.bin/vite-node --script evals/ingest/review/plan.mjs "$click" unused "$out" public-inventory
"$py" -B "$b/plan.py" "$attrs" "$more" "$click" "$out/inventory.json" "$out/prevention.json"
```

The digest must be `ee9e656c7a9bacf17e9b3884c9d92819ed465a53305031b7fdb11de799ca82c7`. With the original ignored journal and responses in place, `node evals/ingest/prevention/audit.mjs evals/results/prevention` checks the public plan, answers, per-call receipts and the earlier budget snapshot. Never reset the journal to rerun an experiment.
