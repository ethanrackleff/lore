# Could a test written from an earlier decision have caught a later bug?

December 25, 2026 · [Study protocol](PROTOCOL.md) · [Frozen suite](suite.json) · [Release and commit evidence](results.json)

The [next study](../prevention/README.md) tested whether asking for contrasting inputs helped protect a rule. It used the same Click examples as diagnostics and added two fresh histories.

**Neither generated suite caught any of four independently reproduced Click regressions.** Both exposed a real change in how a Jinja helper handles an iterator. It remains unconfirmed as a user-facing bug. Supplying history produced fewer alerts about intentional changes, but also fewer usable tests. This experiment found no additional confirmed bug caught only with Lore.

## What we froze

We chose Click 8.1.7 and Jinja 3.0.0, then used all eligible decisions from the previously captured Notion inventory. That gave us 26 accepted Click records and 25 Jinja research proposals. Each pair of requests received the same historical source excerpt and test-writing task. Only one received the decision text. The source area was selected using the decision in both groups. No future issue or proposed fix was in the prompts.

We froze 240 executable tests after two successful runs on the original version. We recorded the digest before inspecting later behavior. Each test ran on its project's cutoff and all subsequent stable descendant tags in the captured history, through Click 8.5.1 and Jinja 3.1.6. These are historical replays of real releases. No defects were planted.

| Measure                                              | Code alone | Code and earlier decision |
| ---------------------------------------------------- | ---------: | ------------------------: |
| Tests admitted from 153 attempts                     |  126 (82%) |                 114 (75%) |
| Decision areas with at least one admitted test       |      48/51 |                     44/51 |
| Tests that stayed green throughout                   |    117/126 |                   110/114 |
| Failed test runs across 23 later releases            |   71/1,464 |                  22/1,314 |
| Distinct intentional changes flagged                 |          3 |                         1 |
| Unconfirmed helper behavior changes identified       |          1 |                         1 |
| Known Click bugs identified in the independent check |        0/4 |                       0/4 |

The **existing-suite baseline** passed on all 25 snapshots, including both cutoffs. The projects' default pytest runs recorded 27,652 passes, 325 skips and 14 expected failures. Click's own configuration excluded 213,000 stress-test instances across seven releases. We used each project's default selection. Counting a test every time it fails on a later release exaggerates the number of problems. All 93 alerts reduced to 13 tests and five changes.

## What the tests actually caught

For each row we reran the exact frozen tests on the parent of the linked commit and on the commit itself. All passed before and failed immediately after. The failures persisted through each project's final observed release.

| First release                                                                                   | Tests triggered                | Interpretation                                                                                                                                                                                          |
| ----------------------------------------------------------------------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Click 8.2.0](https://github.com/pallets/click/commit/5961d31fb566f089ad468a5b26a32f1ebfa7f63e) | 3 code only                    | Click deliberately moved the deprecation label to the end of help text. The tests coupled an unrelated label to the form-feed rule.                                                                     |
| [Click 8.3.0](https://github.com/pallets/click/commit/b64ea07128a6368b5f6f93035c75d5693c7ba572) | 1 code only                    | The test called a private parser method and assumed an explicit `None` meant missing. A sentinel now distinguishes the two.                                                                             |
| [Click 8.4.0](https://github.com/pallets/click/commit/a09c1c655eef3d43181eb46036b66cf058d72df4) | 3 with history                 | The tests required the old generic prompt error. Click deliberately began showing more specific messages with the input masked.                                                                         |
| [Click 8.4.1](https://github.com/pallets/click/commit/32ae2acd3474a57d2450ea849545b2e1258bf76a) | 3 code only                    | Completion now normalizes case-insensitive choices. The [upstream test](https://github.com/pallets/click/blob/8.4.1/tests/test_shell_completion.py#L476-L484) explicitly expects lowercase completions. |
| [Jinja 3.1.0](https://github.com/pallets/jinja/commit/2903565262e6c8971e612a2717feb430e284e4ac) | 2 code only and 1 with history | A non-generator iterator loses its first two fragments in `native_concat`. This contradicts the helper's stated iterable behavior.                                                                      |

The test derived from [Jinja #1086](https://github.com/pallets/jinja/pull/1086) passes an iterator containing two quoted strings and a separator. Python 3.9 and 3.12 both produced `('123', '045')` through Jinja 3.0.3 and only `'045'` in 3.1.0 and 3.1.6. The helper consumes two items while inspecting the input, then puts them back only for a generator. A generator still works. Ordinary template rendering typically supplies a generator or a list. We found no maintainer confirmation, later corrective commit or demonstrated end-user rendering failure. We therefore record one helper-level discrepancy separately.

## Four bugs that escaped

After freezing the tests, a separate reviewer examined release history without seeing the generated tests or their outcomes. The reviewer selected examples in areas covered by the study. We wrote [independent reproductions](controls.py) from those fixes and ran them against the cutoff, a prior good release, an affected release, a fixed release and both sides of the introduction and repair commits. Each reproduction passed before the bug, failed while it was present and passed after the repair. None of the reproductions contributed to either frozen suite's score.

| Click issue                                           | Lost behavior                                                                           | Affected example | Fixed in |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------- | ---------------- | -------- |
| [#2894](https://github.com/pallets/click/issues/2894) | Supplying a flag with an explicit boolean type should pass true to the command.         | 8.2.0            | 8.2.1    |
| [#3298](https://github.com/pallets/click/issues/3298) | Rendering help should work for defaults that reject comparison to a string.             | 8.1.8            | 8.3.3    |
| [#3084](https://github.com/pallets/click/issues/3084) | An option with an optional argument should accept the bare flag and use its flag value. | 8.3.0            | 8.3.2    |
| [#3572](https://github.com/pallets/click/issues/3572) | A prompt should strip styling when color is disabled.                                   | 8.4.0            | 8.5.0    |

All 126 frozen Click tests also ran at the 16 commit boundaries. The private-parser check failed when #3084 began, but stayed red when the bug was fixed. Its assertion described a different behavior. The four cases target related APIs and are a small diagnostic sample. They do not measure recall across all shipped bugs. We excluded three suggested Jinja controls because their documented affected versions included the cutoff. One depended on the Python version.

## Practical implications

The strongest next change is to have Lore identify **what must remain true** and deliberately vary the inputs around it. For a hidden prompt, for example, check that invalid input remains hidden and a retry works. Avoid requiring one exact error sentence. For an option, exercise absence, a bare flag and a supplied value separately. Evaluate that change on fresh history. Keep these four disclosed cases as diagnostics.

The suites are available for offline replay. They have not been installed into either upstream project or made merge requirements. See [the protocol](PROTOCOL.md) for the single-test command and full reproduction steps.

## Cost

The 306 assignments used 188,448 input and 182,601 output tokens. The recorded estimate is **$3.21** at [GPT-5.4 rates](https://developers.openai.com/api/docs/models/gpt-5.4), including incomplete generations. The code-only condition cost $1.55 and averaged 9.15 seconds per request. History cost $1.66 and averaged 9.61 seconds. Together with the [earlier review study](../review/README.md), estimated usage is **$10.77 of $25**. The guard still holds $0.54 for twelve initial rejected or unresolved calls. **$13.69 remains unreserved.** This is a conservative local accounting estimate, not an invoice.
