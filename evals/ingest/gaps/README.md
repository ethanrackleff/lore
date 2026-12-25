# What did the maintainer's tests miss?

December 25, 2026 · [Method and replay](PROTOCOL.md) · [Evidence](results.json) · [Ten optional checks](protect.py) · [Iterator example](partition_stream.py)

**Adding the earlier decision found one extra simulated mistake when the test writer could already see a maintainer's test.** The writer without the decision caught 5 of 23 mistakes that passed the original projects' runtime suites. The writer with the decision caught the same five plus a case where a stream lost data. This is a small exploratory result. We found no confirmed new shipped bug in this follow-up.

## The missing case was a stream that could only be read once

[The original fix](https://github.com/more-itertools/more-itertools/commit/892d0adfcd2a73c69fbe80f187e6cb144edf68fc) restored the behavior of `partition(None, items)`. It separates items by truthiness and preserves their values. The maintainer used `range(3)`, which supports repeated iteration. An independently proposed shortcut gives each output a separate filter over the input. Both filters can traverse a range. On a generator, advancing one filter can silently discard an item the other filter needs.

[The generated test](partition_stream.py) passes a stream of `0, 1, "", 2`. It asks the truthy side for one item and gets `1`. It then expects the other side to return both `0` and `""`. The proposed shortcut has already discarded the zero. All 652 active upstream tests still passed with that edit. The new assertion failed. The same script passed on the historical cutoff and all 21 later more-itertools releases.

Run the example with a local clone that has the release tags. The runner applies the change in a temporary copy. A successful demonstration reports a pass on unchanged code and an assertion failure on the simulated change.

```sh
python3.12 -B evals/ingest/gaps/protect.py more /path/to/more-itertools v8.12.0 --decision 368 --demonstrate
```

## What the comparison measured

Two independent AI authors designed plausible small refactoring mistakes from 24 past decisions, without access to generated tests or subsequent code. Each supplied a separate example that passed on clean source and failed after its edit. One change to duplicate filtering broke an upstream example in another function. It was already covered, leaving 23 opportunities for added protection.

| What the test writer saw                           | Passed twice at cutoff | Mistakes caught beyond the upstream suite |
| -------------------------------------------------- | ---------------------: | ----------------------------------------: |
| Code and a maintainer test, asked to find a gap    |                  62/72 |                                      5/23 |
| Same request plus the decision                     |                  64/72 |                                      6/23 |
| Earlier behavior-focused request with code         |                  59/72 |                                      2/23 |
| Earlier behavior-focused request plus the decision |                  64/72 |                                      9/23 |

Only compare the effect of the decision **within each pair**. The earlier pair used different instructions and came from a separate generation run. Each row has three attempts per decision. Multiple successful attempts count once. Two scripts failed on the clean Python 3.9 comparison environment and received no credit.

The two approaches with history covered ten different mistakes together. The gap request added a check for a class mixing annotated defaults and explicit fields. The earlier prompt alone caught four other mistakes involving dictionary replacement, date ranges, a short preview and immediate validation of a missing chunk size. Showing a test may focus attention on its example. These runs cannot distinguish that explanation from sampling variation or the different prompt.

The ten checks in [protect.py](protect.py) were chosen **after** the simulation. Each failed on its own edit and passed on the original and latest tested tags. They are candidates for review, not an independent estimate of success on future edits. No production setting or required CI check changed.

## What happened on later releases

We ran the 126 admitted scripts 2,079 times across 12 later attrs releases and 21 later more-itertools releases. Two scripts without the decision triggered 12 alerts over six releases. Both relied on support for unhashable keys or items in `unique_everseen`. We confirmed both passed on the parent and failed at [the intentional removal of that fallback](https://github.com/more-itertools/more-itertools/commit/8089263d2374e121ecb8cfdef0f5664bab7bafb1). That is one compatibility change. No group caught a confirmed new bug. The earlier [Click regression](../prevention/README.md#one-test-caught-two-mistakes-in-click) remains separate.

## Correction to the earlier result

Python resolves names in string annotations through the defining module. The runner used a separate dictionary, hiding imported types from [attrs #760](https://github.com/python-attrs/attrs/commit/1499c77e79315ef8c5c98c088dc3ef99bdba72b4). An independent example exposed the error by failing on clean code. We fixed the runner and repeated screening with the original responses. [The correction record](recheck.json) preserves both freezes.

- Five additional gap tests passed on clean code. Both groups gained the same case, so the comparison moved from 5 versus 4 to 6 versus 5.
- Six earlier tests also passed. They all failed before the original fix and passed immediately after it. The earlier behavior-focused result with history rises from 22 to **23 of 24** original mistakes. Its control stays at 3. The earlier ordinary request with history rises from 21 to 22. These tests added 72 clean runs on later releases.
- The original study and its frozen files remain available. The [current comparison](results.json) includes both the original and corrected counts.

## Follow-up on real changes

The [final study](../pull-requests/README.md) froze both techniques on two unfamiliar projects and replayed them against 120 later pull requests, including 80 earlier branch changes. Neither group raised an alert. Four independently reproduced failures illustrate the limits of extrapolating from simulated mistakes.

**Cost.** The 144 requests used 137,022 input and 103,471 output tokens, an estimated $1.894650 at the [GPT-5.4 rates](https://developers.openai.com/api/docs/models/gpt-5.4). The shared $25 allowance has $16.839846 in estimated usage and $0.536036 held for twelve earlier unresolved requests, leaving $7.624118. The earlier $20 allowance was unchanged. All replays run offline.
