# Do earlier engineering decisions help AI coding assistants?

December 24, 2026 · Final study summary

**We found no reliable improvement in real bug fixes from automatically supplying a prior decision.** A carefully written note helped on small, controlled coding tasks. The effect did not carry over consistently to historical bugs in [Pallets Click](https://github.com/pallets/click). The strongest practical finding was that two checks derived from earlier decisions exposed repeatable mistakes in patches that passed the selected upstream tests.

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

## Where the work stopped

We kept human approval, the accepted summaries and existing retrieval policy in place. A future study could ask a reviewer to write a compatibility test from earlier decisions before seeing a solution, then measure missed bugs and false rejections on fresh issues. That experiment remains untested.

The [evaluation index](README.md) links to the methods and reproduction commands. Public manifests, test cases, graders and aggregate findings are in the fork. Raw responses, Notion snapshots, credentials and the local spending ledger stay outside Git. The [final budget record](replay/CONTRAST.md#budget) shows $19.94 reserved against the $20 combined limit. Earlier figures are snapshots from those runs. Reservations include uncertain requests and do not establish the invoiced amount.
