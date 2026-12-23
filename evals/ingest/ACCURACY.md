# Extraction on the 20 development PRs

We replayed the 20 PRs in the [frozen manifest](manifest.json) on December 23, 2026. The implementation was tuned using these cases. The results describe this sample only. An agent reviewed matches against the expected evidence. Human review of the links and decisions is still outstanding.

| Extractor | Decision previews | Core matches | Partial | Negative previews | Rejected outputs |
| --------- | ----------------: | -----------: | ------: | ----------------: | ---------------: |
| Rules v1  |              4/10 |         4/10 |       0 |              0/10 |                0 |
| Rules v2  |              8/10 |         8/10 |       0 |              0/10 |                0 |
| Ollama v2 |              3/10 |         1/10 |       2 |               0/9 |                4 |
| Ollama v3 |              9/10 |         9/10 |       0 |               0/9 |                0 |

Negative cases include five routine and five ambiguous PRs. A core match states the adopted choice and a reason that explains the labeled constraint. Partial previews address the topic but omit a key distinction or put the behavior in the rationale field without explaining why. Rejected outputs failed the unsupported-claim check. Conflict and Multiple are review holds. Skip means no decision was selected. The model comparison excludes #937 in both runs because the baseline packet was blocked by a privacy check before inference. The revised rules screened it as sensitive.

## Case review

| PR   | Rules v1  | Rules v2  | Ollama v2 | Ollama v3 | Evidence check or reason for abstaining                                                                 |
| ---- | --------- | --------- | --------- | --------- | ------------------------------------------------------------------------------------------------------- |
| #963 | Skip      | Skip      | Partial   | Match     | Ollama v2 named a function update without explaining why. V3 explains how to avoid misdiagnosing a 403. |
| #961 | Match     | Match     | Match     | Match     | Skipping an existing version prevents a duplicate publish.                                              |
| #903 | Sensitive | Sensitive | Sensitive | Sensitive | Privacy screening prevented extraction.                                                                 |
| #886 | Match     | Match     | Rejected  | Match     | A typed result distinguishes archived skips from writes.                                                |
| #880 | Conflict  | Match     | Conflict  | Match     | A reported zero has a different meaning from a missing count.                                           |
| #873 | Match     | Match     | Partial   | Match     | Count rows after caps and filtering. Ollama v2 missed the timing.                                       |
| #867 | Conflict  | Match     | Conflict  | Match     | Membership catches IDs outside the first relation position.                                             |
| #866 | Conflict  | Match     | Conflict  | Match     | Deferring URL derivation keeps other staging clients usable.                                            |
| #862 | Skip      | Match     | Rejected  | Match     | Refreshing under the lock avoids merging against stale rows.                                            |
| #857 | Match     | Match     | Rejected  | Match     | Forwarding the typed error preserves metadata for clients.                                              |
| #965 | Skip      | Skip      | Skip      | Skip      | Formatting only.                                                                                        |
| #957 | Skip      | Sensitive | Skip      | Sensitive | Release metadata. The revised privacy screen also matched.                                              |
| #954 | Skip      | Skip      | Skip      | Skip      | Release notes for work implemented elsewhere.                                                           |
| #950 | Skip      | Skip      | Skip      | Skip      | Version synchronization and release notes.                                                              |
| #943 | Skip      | Skip      | Skip      | Skip      | Release bookkeeping.                                                                                    |
| #953 | Conflict  | Multiple  | Conflict  | Multiple  | Several unrelated decisions. The revision identified two distinct pairs.                                |
| #952 | Skip      | Skip      | Rejected  | Skip      | A mixed experiment and rollout with no qualifying pair.                                                 |
| #941 | Sensitive | Sensitive | Sensitive | Sensitive | Privacy screening prevented extraction.                                                                 |
| #937 | Skip      | Sensitive | Excluded  | Excluded  | Blocked from inference and excluded from both model denominators.                                       |
| #879 | Skip      | Skip      | Skip      | Skip      | A design with no implementation in the PR.                                                              |

The #867 preview explains why secondary IDs matter but omits the separate requirement to keep unrelated links. If that omission warrants partial credit, the revised counts fall to 7/10 for rules and 8/10 for Ollama. The #886 preview explains how to distinguish an archived skip, without detailing the downstream cache policy. The #857 preview preserves typed error metadata without specifically naming retryability.

## Method and limits

The replay used Node 22.16.0 and the same cloud-disabled local `qwen3:4b` digest in both runs, `359d7dd4bcdab3d86b87d73ac27966f4dbb9f5efdfcc75d34a8764a09474fae7`. The baseline used the guarded importer before this revision. It was measured afresh, independently of the exploratory [earlier runs](OBSERVATIONS.md).

- We supplied the frozen GitHub snapshots to the importer's dry-run path in memory, restoring changed paths from each merge commit and its first parent. All 20 canonical hashes matched. Vault access and writes were disabled.
- We ran each version’s routine, sensitivity, conflict and context checks before calling its local adapter, then passed the results back through that version’s validator. Every preview quoted its linked source exactly and every suggested path appeared in the diff. No live link availability check was made in this replay.
- The baseline made seven chat requests. The revision made nine. Each revised prompt offered a single linked choice and reason or an abstention. Removing uncited excerpts left the available passages identical. No chat request was needed for #952 because no passages qualified. This set cannot measure ranking among competing options or separate the effect of the model from improved screening and passage selection.
