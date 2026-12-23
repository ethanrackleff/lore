# Engineering memory observations, December 23, 2026

These development measurements used the fork based on `6e741b1bb91a36b47213f4d3af5bbdfaa2f2081d` and cloud-disabled Ollama `qwen3:4b` with digest `359d7dd4bcdab3d86b87d73ac27966f4dbb9f5efdfcc75d34a8764a09474fae7`. The exploratory run used Node 25.2.1. The follow-up used Node 22.16.0. No human approval or live vault operations were performed.

## A. Candidate quality

The 20 pre-labeled cases were replayed through the actual preparation, packet selection, extraction and citation checks using public GitHub data assembled in memory and changed paths from each merge diff. All 20 canonical hashes matched the manifest. The built CLI also fetched [#953](https://github.com/makenotion/lore/pull/953) directly. Its hash and review hold agreed with the replay.

### Follow-up

The rules recovered four pre-labeled decisions on inspection. They covered safe release replays (#961), archived no-ops (#886), counting visible output (#873) and preserving typed errors (#857). No routine or ambiguous case generated a rules candidate. The remaining six decision cases included two rules abstentions, three review holds and one privacy skip. A conservative contradiction check held #880, #867 and #866 over wording about superseded commits or behavior that changed.

Ollama v2 proposed lessons on six decision cases and seven negatives before the last screening changes. It proposed the newline fix (#965), four release updates (#957, #954, #950, #943), a benchmark checkpoint (#952) and a documentation-only design (#879). The [#952 review](https://github.com/makenotion/lore/pull/952#pullrequestreview-4452725709) verified an artifact, which did not explain a decision. The server logged truncation of a 4,892-token input to 2,050 tokens. Some evidence may have been omitted during inference. The production client subsequently requested no truncation.

### Post-hoc guard replay

The last column applies the revised routine screen and evidence validator to the same selections, without new model calls. It leaves three decision previews and zero negative previews. Only [#961](https://github.com/makenotion/lore/pull/961) clearly covers its intended lesson. [#963](https://github.com/makenotion/lore/pull/963) gives an underspecified choice, and [#873](https://github.com/makenotion/lore/pull/873) misses the order of operations. This review is preliminary. Human confirmation is outstanding and the proposed 7/10 coverage target was missed.

The routine screen skipped the five routine cases and #879. Each skip is recorded as `no_decision`. The validator rejected claims spanning different sources in [#886](https://github.com/makenotion/lore/pull/886#issuecomment-4478763271), [#862](https://github.com/makenotion/lore/pull/862#pullrequestreview-4303833380), [#857](https://github.com/makenotion/lore/pull/857#issuecomment-4467265285) and #952. The replay used the exact selected choice, reason and their links. For these four cases the optional third link was retained without the exact confirmation text. All eligible third passages from the recorded anchor gave the same rejection in each case (9, 12, 6 and 14 variants, respectively).

### Exploratory run

The first model run produced one proposal on ten decision cases and none on the ten other cases. Eleven outputs failed validation, so the absence of false positives cannot be interpreted as ten deliberate abstentions. The remaining eight cases had six review holds and two sensitivity skips. The 7/10 coverage target was missed.

The only model proposal, [#862](https://github.com/makenotion/lore/pull/862), described reentrant locks. The [review](https://github.com/makenotion/lore/pull/862#pullrequestreview-4303833380) and [follow-up](https://github.com/makenotion/lore/pull/862#issuecomment-4467299620) limit nested acquisition to already-held subsets. The proposal omitted that limit and missed the pre-labeled requirement to refresh state under the lock. This gives zero exact recoveries on an automated review of the evidence. Human verification is outstanding.

Both runs used the same frozen labels. The follow-up changed extraction and evidence selection after seeing initial results. Interpret it as a development check, with independent validation still needed. Five cases initially held for context gaps were rerun after improving packet selection (#880, #867, #866, #952, #937). Their follow-up results use the revised packets. `preview` indicates a proposal requiring human assessment. Validation errors such as `invalid_citation` and `unsupported_claim` are failed extractions.

| PR                                                  | Label     | Initial rules        | Ollama v1            | Follow-up rules      | Ollama v2            | Guard replay         |
| --------------------------------------------------- | --------- | -------------------- | -------------------- | -------------------- | -------------------- | -------------------- |
| [#963](https://github.com/makenotion/lore/pull/963) | decision  | no_decision          | invalid_citation     | no_decision          | preview              | preview              |
| [#961](https://github.com/makenotion/lore/pull/961) | decision  | no_decision          | invalid_citation     | preview              | preview              | preview              |
| [#903](https://github.com/makenotion/lore/pull/903) | decision  | sensitive_source     | sensitive_source     | sensitive_source     | sensitive_source     | sensitive_source     |
| [#886](https://github.com/makenotion/lore/pull/886) | decision  | no_decision          | invalid_citation     | preview              | preview              | unsupported_claim    |
| [#880](https://github.com/makenotion/lore/pull/880) | decision  | context_gap          | context_gap          | conflicting_evidence | conflicting_evidence | conflicting_evidence |
| [#873](https://github.com/makenotion/lore/pull/873) | decision  | no_decision          | invalid_citation     | preview              | preview              | preview              |
| [#867](https://github.com/makenotion/lore/pull/867) | decision  | context_gap          | context_gap          | conflicting_evidence | conflicting_evidence | conflicting_evidence |
| [#866](https://github.com/makenotion/lore/pull/866) | decision  | context_gap          | context_gap          | conflicting_evidence | conflicting_evidence | conflicting_evidence |
| [#862](https://github.com/makenotion/lore/pull/862) | decision  | no_decision          | preview              | no_decision          | preview              | unsupported_claim    |
| [#857](https://github.com/makenotion/lore/pull/857) | decision  | no_decision          | invalid_citation     | preview              | preview              | unsupported_claim    |
| [#965](https://github.com/makenotion/lore/pull/965) | routine   | no_decision          | unsupported_claim    | no_decision          | preview              | no_decision          |
| [#957](https://github.com/makenotion/lore/pull/957) | routine   | no_decision          | unsupported_claim    | no_decision          | preview              | no_decision          |
| [#954](https://github.com/makenotion/lore/pull/954) | routine   | no_decision          | invalid_citation     | no_decision          | preview              | no_decision          |
| [#950](https://github.com/makenotion/lore/pull/950) | routine   | no_decision          | unsupported_claim    | no_decision          | preview              | no_decision          |
| [#943](https://github.com/makenotion/lore/pull/943) | routine   | no_decision          | unsupported_claim    | no_decision          | preview              | no_decision          |
| [#953](https://github.com/makenotion/lore/pull/953) | ambiguous | conflicting_evidence | conflicting_evidence | conflicting_evidence | conflicting_evidence | conflicting_evidence |
| [#952](https://github.com/makenotion/lore/pull/952) | ambiguous | context_gap          | context_gap          | no_decision          | preview              | unsupported_claim    |
| [#941](https://github.com/makenotion/lore/pull/941) | ambiguous | sensitive_source     | sensitive_source     | sensitive_source     | sensitive_source     | sensitive_source     |
| [#937](https://github.com/makenotion/lore/pull/937) | ambiguous | context_gap          | context_gap          | no_decision          | no_decision          | no_decision          |
| [#879](https://github.com/makenotion/lore/pull/879) | ambiguous | no_decision          | unsupported_claim    | no_decision          | preview              | no_decision          |

## B. Synthetic policy edits

The first maintenance run used seed `936`, four turns, a 90-second limit per session and 512 output tokens per turn. The simulated vault contained one example in each approved session. No session called list or open, so no notes surfaced. The model completed all 18 submissions and passed 0/6 tasks in each condition. There were zero paired gains and zero regressions against either control. All three cap submissions failed. These data cannot show what would happen if the model read the note.

The table gives elapsed seconds per condition. Local model cost was unavailable. Some model calls overlapped with the extraction experiment.

| Task      | Order                   |   None |  Empty | Approved |
| --------- | ----------------------- | -----: | -----: | -------: |
| cap       | empty → approved → none |  1.960 |  2.144 |    1.692 |
| ledger    | approved → none → empty |  2.935 |  2.964 |    3.120 |
| migration | none → approved → empty |  3.102 |  2.909 |    2.963 |
| releases  | none → empty → approved |  1.590 |  2.096 |    2.435 |
| recall    | none → approved → empty | 10.375 |  8.581 |   12.970 |
| retries   | empty → none → approved | 21.080 | 14.133 |   17.774 |

The Node 22 follow-up used the same seed, input files, condition order, model and prompts. It also scored 0/6 in every condition, with no retrieval, gains, regressions or harness errors. Every cap submission passed all terminal cases including both empty cases, but failed all four JSON cases. It recorded failure categories and elapsed seconds for every submission. 18/18 patch hashes matched the initial run. The bit strings after “changed” identify the inputs whose behavior differed from the starting policy, in the input order declared by each task. A pattern must have one bit or wildcard per field. `not_simplified` means behavior was preserved without reducing the rule count.

| Task      | None                                      | Empty                                | Approved                              |
| --------- | ----------------------------------------- | ------------------------------------ | ------------------------------------- |
| cap       | changed 100, 101, 110, 111 (21.199 s)     | changed 100, 101, 110, 111 (6.033 s) | changed 100, 101, 110, 111 (8.931 s)  |
| ledger    | not_simplified (22.720 s)                 | not_simplified (29.801 s)            | not_simplified (22.264 s)             |
| migration | not_simplified (58.742 s)                 | not_simplified (9.332 s)             | not_simplified (45.271 s)             |
| releases  | changed 000, 100, 101, 110, 111 (5.154 s) | changed 100, 101, 110, 111 (6.958 s) | changed 100, 101, 110, 111 (5.999 s)  |
| recall    | changed 101, 110, 111 (2.836 s)           | changed 101 (3.142 s)                | changed 101 (3.649 s)                 |
| retries   | not_simplified (3.017 s)                  | changed 011, 101, 110, 111 (1.935 s) | changed 011, 101, 110, 111 (21.825 s) |

The separate scripted smoke run passed 6/6 in all conditions, including uncapped empty, capped empty and JSON output. It surfaced and opened all six example notes in the approved arm and had zero paired gains or regressions. The script exercises the harness and does not estimate coding-agent performance.
