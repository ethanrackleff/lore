# Testing for missing regression coverage

[Findings](README.md) · [Source test map](test-map.json) · [Frozen scripts](suite.json) · [Refactoring challenges](challenges.json) · [Results](results.json)

## Design and limits

We reused the [attrs](../prevention/attrs.json) and [more-itertools](../prevention/more.json) research drafts. The unit of analysis is one selected past decision and one independent change to its API. Every request received the same cutoff code excerpt as the prior study and a focused maintainer test. Only the history condition also received the decision text. Both groups had three calls per decision with matched focus, GPT-5.4 snapshot 2026-03-05, low reasoning effort, 1,300 output tokens, no tools and no provider-side storage. The requests contain public material only. No automated retrieval or new vault approvals were evaluated.

A curator found 27 test references for 24 decisions. For 20 decisions we extracted tests at the original fix. For more-itertools 423, 483 and 488 the fix had no focused test change. For 539 an early test did not call the function correctly. We used relevant tests from the cutoff for these four and recorded each substitution. A maintainer excerpt cannot establish what the entire project covers. That is why we ran the complete runtime suites.

Independent AI authors had access only to historical source, decisions and earlier tests. They intentionally sought plausible changes that might survive upstream tests. This makes the 23 surviving edits a challenge set, not a measure of the projects' defect rate. An additional reviewer checked all witnesses without seeing generated outcomes. Some changes closely exercise the recorded rule, especially 539 and 573. The 483 shortcut fails for a whole pool even at small sizes. A detection there does not prove stack safety. The 534 check requires stricter read-ahead behavior than support for infinite input alone.

The plan was recorded before generation. We screened the scripts, required a real assertion and two successful independent runs, then froze the suite. Eight responses were incomplete and ten scripts failed on unchanged code after the correction. The [first freeze and correction](recheck.json) document the runner fix discovered after starting the first replay. No test was regenerated. These release histories had already been studied. No later issue, challenge or solution was supplied to the writer.

## Offline use

Use the Python 3.12 environment and full local clones with tags described in the [prevention protocol](../prevention/PROTOCOL.md#run-the-checks-locally). The analysis also uses the Python 3.9.6 environment described [under the original controls](../prevention/PROTOCOL.md#reproduce-the-evidence). Only run reviewed libraries and scripts in a restricted environment. The import screen, process timeouts and Python hooks cannot isolate arbitrary code at the operating-system level.

```sh
g=evals/ingest/gaps
py=python3.12
py39=/absolute/path/to/python3.9
attrs=/path/to/attrs
more=/path/to/more-itertools
"$py" -B -m unittest discover -s "$g" -p 'test_*.py'
"$py" -B "$g/protect.py" attrs "$attrs" 26.1.0
"$py" -B "$g/protect.py" more "$more" v11.2.1
"$py" -B "$g/protect.py" more "$more" v8.12.0 --decision 368 --demonstrate
```

For normal use select a revision and optionally a decision. An unexpected failure exits with status 1. Demonstration mode requires the cutoff and one decision. It verifies the clean run and the simulated failure. Selection uses only tests with historical decisions that detected a change missed by the upstream suite. Ties prefer the gap request and then the earliest attempt. No later outcomes are used for selection.

## Reproduce the study

```sh
out=$(mktemp -d)
hash=f49a6c2282cec1169d455d3593354a7b7120a8f7c7726bce76b2b2341d3e4c2a
"$py" -B "$g/prepare.py" "$attrs" "$more" "$out/gaps.json"
"$py39" -B "$g/challenge.py" "$attrs" "$more" "$out/controls"
"$py" -B "$g/evaluate.py" measure "$attrs" "$more" "$out" "$hash" --python39 "$py39"
"$py" -B "$g/evaluate.py" replay "$attrs" "$more" "$out" "$hash"
"$py" -B "$g/score.py" "$out" "$out/results.json"
```

The reconstructed plan must have SHA-256 `bbde2ccab2bec155f99b3265e0e28f0a0c239c720a9dd9cf7dbdd4f69e8165e5`. The suite digest uses sorted, compact JSON. The independent challenges use the exact file digest recorded in [score.py](score.py). Compare parsed JSON with [results.json](results.json). Earlier frozen tests, corrected additions and release revisions are included in the repository. Recreating or paying for model requests is unnecessary. With the original private usage journal and response files still present, `node evals/ingest/prevention/audit.mjs evals/results/gaps gaps` verifies the requests, responses and budget receipts.

The mutation comparison uses Python 3.9.6 for both project tests and generated tests. For each related decision, run its checks against clean code and an isolated edit. The independent witness must pass clean and fail changed. An upstream failure removes the edit from the added-coverage denominator. An error in the upstream environment aborts scoring. A test gets credit only for a clean pass followed by a changed assertion failure or exception. A script failing on clean Python 3.9 receives no credit even if it passed the Python 3.12 release screen. Run release checks on Python 3.12 against the same tags as the earlier study and compare against the [matching original test results](../prevention/results.json). Count repeated alerts separately from distinct defects.
