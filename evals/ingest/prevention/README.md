# Can a past engineering decision prevent a future mistake?

December 25, 2026 · [Method](PROTOCOL.md) · [Frozen tests](suite.json) · [Results](results.json) · [Offline runner](guard.py)

**Past decisions helped the model write tests that catch a repeat of the original mistake.** On two fresh projects, the same behavior-focused instruction caught 23 of 24 original mistakes after a [runner correction](../gaps/README.md#correction-to-the-earlier-result) with the decision and 3 of 24 without it. The decision text explained most of the difference. Asking for contrasting inputs improved coverage by just one decision when history was already present.

The later-release result was more limited. None of the history-assisted tests caught a confirmed new bug on the two fresh projects. In a separate Click diagnostic, one test caught a shipped regression that led maintainers to withdraw a release. That example demonstrates how the approach can work. It does not establish a general reduction in shipped bugs.

The [follow-up experiment](../gaps/README.md) checks for additional coverage beyond what the maintainers already tested.

## Did the tests capture the earlier lesson?

**Correction on December 25.** The table and replay below preserve the original freeze. The runner hid imported type names for attrs #760. Rechecking the same responses restored three tests per history group. The ordinary history condition now covers 22 of 24 decisions and the behavior-focused history condition covers 23 of 24. Both groups without history are unchanged. All six restored tests passed on every later attrs release. [Correction evidence](../gaps/recheck.json)

We chose twelve earlier fixes each from [attrs](attrs.json) and [more-itertools](more.json). All groups saw the same public API and source at the cutoff. We varied whether the writer received the decision and whether it had to state a behavior, predict a mistake and exercise contrasting inputs. Each condition had three attempts per decision.

| What the test writer received           | Passed twice at cutoff | Tests that caught the original mistake | Decisions covered at least once |
| --------------------------------------- | ---------------------: | -------------------------------------: | ------------------------------: |
| Code                                    |                  63/72 |                                   8/72 |                            6/24 |
| Code and decision                       |                  62/72 |                                  55/72 |                           21/24 |
| Code and behavior instruction           |                  59/72 |                                   5/72 |                            3/24 |
| Code, decision and behavior instruction |                  61/72 |                                  57/72 |                           22/24 |

A credited test had to fail on the original parent, pass on the historical fix, and exercise the recorded behavior. Two AI reviewers, blinded to the assigned condition, agreed on all 128 candidates. They [excluded three](adjudication.json) that checked permutation order or resumption instead of singleton tuple behavior. The 125 remaining tests cover 23 distinct source fixes across all groups.

With ordinary instructions, adding history gained 16 decisions and lost one. With behavior-focused instructions, adding history gained 19 and lost none. The latter group covered 11 of 12 in each project. Repeated attempts are correlated. The source fixes were chosen for testability and the notes were curated in hindsight. Rediscovering an existing bug may duplicate a test the maintainer already wrote.

## Did the tests catch a different bug later?

We froze 245 tests across the two fresh projects and ran them 4,110 times on 33 later releases. Each project's original runtime suite also passed on the two cutoffs and all 33 releases. We counted 34,105 passing upstream test instances, 283 skips and 13 expected failures. These totals include repeated checks across releases.

Five generated tests changed state. They covered three behaviors.

- **attrs field aliases.** A code-only test with the behavior instruction assumed that renaming a field would leave it equal to a field with the new name. It failed when [aliases arrived in 22.2.0](https://github.com/python-attrs/attrs/commit/ee3ecb112f6af7f131a518058b2d0a7793edaa06) and passed again when [26.1.0 changed automatic alias handling](https://github.com/python-attrs/attrs/commit/862696afb52fb7c0d47d45e05ec4feb844c11001). The maintainer issue concerned aliases during field transformation. Our test exercised equality outside that workflow. We report this separately as a compatibility signal.
- **more-itertools duplicate filtering.** Three tests without history still expected unhashable input to work after [11.0.0 deliberately removed that fallback](https://github.com/more-itertools/more-itertools/commit/8089263d2374e121ecb8cfdef0f5664bab7bafb1).
- **more-itertools empty input.** One test with history and the behavior instruction protected the original empty-input rule but also required an empty group when splitting was explicitly disabled. [11.2.0 deliberately corrected the latter behavior](https://github.com/more-itertools/more-itertools/commit/ce676d24136e6efa932df8a4f3bf4801b89e1dd0). That second assertion created a false alarm.

Two reviewers who had not seen our tests selected [independent examples](holdouts.json) from later history. All four conditions missed three confirmed attrs regressions involving slotted state and converters, and one accidental removal of the more-itertools `pairwise` export. A fifth case involving a predicate that exhausts an iterator was restored during an optimization, without explicit confirmation. The independent cases cover related areas, including APIs outside the exact targets. This sample cannot measure recall over all future bugs. A run with no alerts is not necessarily better.

## One test caught two mistakes in Click

Click was a previously studied project. Six decisions and 72 assignments were reserved for diagnostics, of which 65 passed twice. We kept these out of the fresh results.

[Click #1301](https://github.com/pallets/click/pull/1301) taught us that a paired option with an explicit boolean type must support both spellings. The [existing test](https://github.com/pallets/click/blob/8.2.2/tests/test_options.py#L858-L865) checked that the command could run. The [new test](examples/click_paired_flag.py) also checked the value received by the callback when no spelling was supplied.

| Snapshot               | Omitted                     | Positive flag | Negative flag | Result |
| ---------------------- | --------------------------- | ------------- | ------------- | ------ |
| Before #1301           | Command construction failed | —             | —             | Failed |
| #1301, 8.1.7 and 8.2.1 | None                        | True          | False         | Passed |
| 8.2.2                  | False                       | True          | False         | Failed |
| 8.3.0 through 8.5.1    | None                        | True          | False         | Passed |

The same frozen test changed from passing to failing at [the introducing commit](https://github.com/pallets/click/commit/9caedb9206103dfb5465e1916bc2f13b9c10c0e4) and back to passing at [the repair](https://github.com/pallets/click/commit/b64ea07128a6368b5f6f93035c75d5693c7ba572). All 899 active upstream tests passed on 8.2.2. [PyPI records why the maintainers withdrew that release](https://pypi.org/project/click/8.2.2/). Only one of the three attempts with both inputs caught it. The other groups did not. This bug was separate from the four known Click diagnostics, which all groups still missed. Five additional Click tests flagged intentional changes to hidden prompt messages.

## Use the results

[guard.py](guard.py) defaults to the first historically verified test per decision in the combined condition. It uses no later outcomes to select tests. On the latest replayed tags it passed 11/11 for attrs and 10/11 for more-itertools. Review the empty-input alert before adopting that test. The runner is local and opt-in. No upstream repository, production vault setting or CI gate was changed.

The next practical step is to compare the proposed assertion with the original PR's test. Keep an additional test when it protects an observable case that is missing, such as the omitted flag. Require review of any new assumption. The empty-input example shows why it is risky to freeze an incidental behavior.

**Cost.** The 360 requests used 281,058 input and 231,461 output tokens for an estimated $4.17. Across the separate $25 allowance the journal recorded $14.945196 of estimated usage and held $0.536036 for twelve earlier unresolved requests. That leaves $9.518768 available. The previous $20 budget was unchanged. Replays are offline.
