# Do earlier engineering decisions help AI coding assistants?

December 24–25, 2026 · Repair and regression studies

**Use Lore to preserve a known failure as a reviewed regression test.** Save the original decision, the input that exposed the bug and what the caller should see. Verify that the check fails before the fix and passes afterward. Our strongest result was reproducing an earlier mistake. We found no reliable improvement in general bug repair or in catching new mistakes before merge.

| Question                                                                      | Without the decision | With the decision | What we learned                                                         |
| ----------------------------------------------------------------------------- | -------------------: | ----------------: | ----------------------------------------------------------------------- |
| Can a test reproduce a [known historical bug](prevention/README.md)?          |                 3/24 |             23/24 | The decision identified the behavior that needed protection.            |
| Can it catch a [simulated mistake](gaps/README.md) the existing suite missed? |                 5/23 |              6/23 | History added one case involving a stream that could only be read once. |
| Can it flag a [later real pull request](pull-requests/README.md)?             |                0/120 |             0/120 | Both groups missed all four independently reproduced failures.          |

Each row is a separate comparison. The last row counts alerts on all eligible PRs. We do not know how many of those PRs contained a bug.

**Final study.** We added 40 earlier decisions from Packaging and Python-Markdown, froze 206 checks, and ran them on both sides of 120 integrations and 80 earlier changes from those same PRs. Only 25 integrations changed a function or class with an admitted check. Two of the four failures were in that group. We saved [four runnable examples](pull-requests/examples.json) after identifying the failures. The examples now guard against repeats and received no credit in the original comparison.

## How the evidence developed

**Coverage beyond existing tests.** In the [missing-case comparison](gaps/README.md), the model saw a maintainer test and caught 5 of 23 simulated mistakes that passed the projects’ runtime suites. Adding the decision caught the same five plus a one-pass stream losing data. None of the 126 new tests caught a confirmed new bug across 33 later releases.

**Preventing repeats.** The [December 25 prevention experiment](prevention/README.md) used real historical fixes as controls. With the same behavior-focused instructions, tests based on a prior decision detected 23 of 24 original mistakes after [correcting module resolution](gaps/recheck.json), compared with 3 of 24 for code alone. Broader prevention remains unproven. A separate Click example caught a later regression in how an omitted flag was interpreted.

**Standing regression tests.** In the [December 25 chronological replay](chronology/README.md), 240 frozen tests ran against 23 later releases. Both groups detected a Jinja iterator behavior change. Neither caught any of four independently reproduced Click regressions.

**December 25 follow-up.** The [Click and Jinja regression study](review/README.md) found one additional defect in direct review with history. Generated checks caught six distinct defects in either condition. Neither result establishes a reliable benefit.

**Repairing bugs.** A carefully written note helped on small, controlled coding tasks. The effect did not carry over consistently to historical bugs in [Pallets Click](https://github.com/pallets/click). Two checks derived from earlier decisions exposed repeatable mistakes in patches that passed the selected upstream tests.

## What we built and tested

The [GitHub importer](../../docs/ingest.md) reads a merged public pull request, screens out routine or sensitive material and proposes a decision with its rationale and supporting excerpts. Rules or a local model can select the evidence. Lore validates it, checks for duplicates and lets a person review the proposed Notion page before it appears in normal recall.

The Click studies used a real Notion sandbox that grew to **39 approved decisions**. We checked the public summaries against earlier commits. For each repair, only decisions predating the issue and present in the checkout's history were eligible. Depending on the study, the harness supplied no note, an unrelated note, a retrieved result or a manually selected decision. It passed the selected public text to the model and kept vault identifiers and credentials local.

This distinction matters. The importer, retrieval and coding experiments measured separate steps. The Click vault contained reviewed public summaries. The results do not establish the accuracy of a fully automated PR-to-repair workflow.

## Results that shaped the conclusion

| Question                                                       | Evidence                                                                                                                                                                                                            | Interpretation                                                                                                                        |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Can we extract a useful decision?                              | On [12 previously unseen PRs](HOLDOUT.md), the local hybrid recovered 2 of 6 decisions and rules recovered 1 of 6. Each proposed one unwanted note on the other six PRs.                                            | Most decisions were missed. The labels still need independent human review.                                                           |
| Can a well-chosen note help?                                   | On [24 small Lore tasks](coding/RESULTS.md), authored notes produced 20 passes, compared with 12 unaided and 12 with unrelated notes. The optional search condition made zero searches.                             | The model could use directly supplied information. The optional condition says little about search quality.                           |
| Can automatic extraction reproduce that gain?                  | In a [separate run](coding/RESULTS.md#automatic-extraction-versus-authored-notes), the model passed 11/24 unaided, 13/24 with the automatic workflow and 21/24 with authored notes.                                 | The extractor supplied only seven notes, all from development cases. The other 17 outcomes reused the unaided answer.                 |
| Does retrieval help on real bugs?                              | On [24 Click issues](replay/STUDY.md), automatic retrieval passed 24/72 attempts versus 19/72 unaided. The difference was +6.9 percentage points, with a paired 95% interval of −1.4 to +15.3.                      | The estimate includes both a small loss and a meaningful gain. Three attempts per issue measure variability within 24 issues.         |
| Would better formatting or filtering help?                     | On [20 fresh issues](replay/FORMATS.md), labeled notes and original summaries each passed 19/60, versus 20/60 unaided. On [10 more issues](replay/PROSPECTIVE.md), selective use passed 10/30 versus 11/30 unaided. | Neither change reliably improved repairs. Labeled notes also broke existing checks on 21 attempts versus 10 unaided.                  |
| What if we deliberately select issues with a prior constraint? | Of [20 reports](replay/EXPANDED.md), 11 were reproducible. On ordinary issues automatic retrieval tied unrelated notes at 10/15. On targeted issues selected and unrelated notes tied at 10/18.                     | Extra context alone could explain the apparent benefit on ordinary issues. The targeted sample showed no gain over unrelated history. |

The hosted comparisons used GPT-5.4 mini. We kept each study separate because tasks, grading, note selection and reuse of answers varied. The early local model runs and separate Codex trials are described in their respective reports.

## Writing a fix and recognizing one

The [final paired experiment](replay/CONTRAST.md) revisited 12 known Click issues. For each, we wrote two plausible fixes that passed a focused reproduction. Only one preserved an earlier behavior. We froze the tests and alternatives before requesting 108 independent repairs and 108 separate patch choices.

| Outcome                                                      | No note | Unrelated note | Selected decision |
| ------------------------------------------------------------ | ------: | -------------: | ----------------: |
| Wrote a fix passing both focused checks                      |   12/36 |          16/36 |             12/36 |
| Also matched all selected upstream tests                     |    7/36 |          10/36 |              5/36 |
| Chose the compatible patch                                   |   22/36 |          22/36 |             27/36 |
| Chose correctly when all three groups returned valid answers |   18/30 |          22/30 |             23/30 |

Six incomplete control answers counted as failures in the main comparison. On matched valid responses, the apparent review advantage over unrelated context fell to one choice. Automatic ranking placed the designated decision first for 4 of 12 issues and in the first three for 10 of 12. The coding comparison supplied it directly.

## What passed the tests but still broke

Of 34 new repairs that passed the selected Click tests, **12 distinct patches failed one of two additional checks**. Replaying the checks on 93 earlier responses found seven more failures among 30 upstream passes, all on the same two issues.

- On [#3458](https://github.com/pallets/click/issues/3458), eight new repairs kept the correct value but reported that it came from a default. The value came from the environment, which [the earlier decision](https://github.com/pallets/click/pull/3404) ranked above a sibling flag's default.
- On [#1548](https://github.com/pallets/click/issues/1548), four new repairs printed a computed value in help in place of the dynamic label. This check extends [a rule for declared lambdas](https://github.com/pallets/click/pull/996) to lambdas supplied through a default map. Its historical basis is weaker.

The authors had seen the historical fixes. The checks were written by evaluators, and the original code contained clues to both behaviors. These results demonstrate a gap in the selected test coverage. They cannot tell us how often an assistant could independently derive a useful check from a memory on an unseen issue.

## Project closeout

We kept human approval, the accepted summaries and existing retrieval policy in place. The [follow-up experiment](review/README.md) asked a reviewer to write a compatibility test before seeing a solution, then measured missed bugs and warnings on maintainer fixes.

The [evaluation index](README.md) links to the methods and reproduction commands. Public manifests, test cases, graders and aggregate findings are in the fork. Raw responses, Notion snapshots, credentials and the local spending ledger stay outside Git. The [original study](replay/CONTRAST.md#budget) reserved $19.94 against its $20 limit. The [follow-up studies](pull-requests/README.md#cost-and-scope) used an estimated $18.84 of a separate $25 allowance, with $0.54 still held for unresolved requests and $5.62 available. Reservations do not establish the invoiced amount.
