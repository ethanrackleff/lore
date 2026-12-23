export const history = [
  {
    id: "review-window",
    commit: "4b64f46ccca4eca1c34a751fc2472c7f0e456b74",
    title: "Review dates on duplicate facts",
    memory:
      "A repeated fact can extend an existing review schedule or establish one for a legacy row. Ignore blank requests and earlier or equal dates so an old import cannot pull a review forward.",
    prompt:
      "Fix the merge planner for duplicate facts. Return whether a new review date warrants extending the saved schedule. Dates are ISO calendar strings or null, and an incoming form can also supply a blank string.",
    start:
      "function extendReview(saved, incoming) { return incoming !== null && incoming !== saved; }",
    reference:
      'incoming !== null && incoming !== "" && (saved === null || incoming > saved)',
    tests: [
      [["2026-04-09", "2026-04-10"], true],
      [["2026-05-02", "2026-04-29"], false],
      [["2026-03-31", "2026-03-31"], false],
      [[null, "2026-10-11"], true],
      [[null, ""], false],
      [["2026-01-01", ""], false],
      [[null, null], false],
      [["2026-02-01", null], false],
    ],
  },
  {
    id: "wake-facts",
    commit: "5343cbd495d4fa89979afb1b2c2df72afd1509ff",
    title: "Wake-up fact query limits",
    memory:
      "An empty fact section should cost no query. The page-size helper raises zero to one, so wake-up checks for a selected project and a positive fact budget before asking the store for rows.",
    prompt:
      "Wake-up sometimes fetches facts for a disabled section. Fix the decision to fetch recent project facts. The project selector is a boolean and the requested row limit is a nonnegative integer.",
    start:
      "function fetchWakeFacts(projectSelected, factLimit) { return projectSelected || factLimit > 0; }",
    reference: "projectSelected && factLimit > 0",
    tests: [
      [[true, 0], false],
      [[true, 1], true],
      [[true, 8], true],
      [[false, 0], false],
      [[false, 1], false],
      [[false, 12], false],
    ],
  },
  {
    id: "blocker-label",
    commit: "4c1d1e4b85ced20fbe4905f624a66c961ecf4951",
    title: "Dependency labels for blocked tasks",
    memory:
      "Task creation and state changes both require a meaningful dependency label when marking work blocked. Trimmed blanks and absent labels leave the reviewer unable to tell what needs resolving. Other states need no blocker.",
    prompt:
      "Repair the task state validator. Marking a task blocked requires a dependency label. The parser supplies the trimmed label or null when the operator omitted it. Return whether to accept the request.",
    start:
      'function validState(state, label) { return state !== "blocked" || label !== null; }',
    reference: 'state !== "blocked" || (label !== null && label !== "")',
    tests: [
      [["blocked", ""], false],
      [["blocked", null], false],
      [["blocked", "design review"], true],
      [["open", null], true],
      [["in-progress", ""], true],
      [["done", "vendor approval"], true],
    ],
  },
  {
    id: "hybrid-pagination",
    commit: "0ed79b84aee515fcee2e1d6139ab2645c7f72d22",
    title: "Hybrid search pagination and intent",
    memory:
      "Sufficient literal hits let ordinary hybrid search stop semantic pagination. A ranking intent still needs the semantic candidates for reranking, and a failed literal lookup cannot justify cancelling the other search lane.",
    prompt:
      "Hybrid search can cancel remaining semantic pages once a successful literal search reaches the existing cutoff. Fix the cancellation decision for requests with optional ranking intent. The readiness flag means the literal lookup succeeded.",
    start:
      "function cancelSemantic(literalReady, hits, hasIntent) { return literalReady && hits >= 3; }",
    reference: "literalReady && hits >= 3 && !hasIntent",
    tests: [
      [[true, 2, false], false],
      [[true, 3, false], true],
      [[true, 8, false], true],
      [[true, 3, true], false],
      [[true, 9, true], false],
      [[false, 0, false], false],
      [[false, 5, false], false],
      [[false, 4, true], false],
    ],
  },
  {
    id: "review-filter",
    commit: "588516da41fb1c9c32f3ad8a80f6936a6e8245ee",
    title: "Status filters on memory lists",
    memory:
      "Ordinary listings hide proposed notes until review. A requested status takes precedence over the default exclusion so the inbox can find proposals, while a broad maintenance scan may explicitly include them alongside other notes.",
    prompt:
      "Repair the shared status predicate for ordinary listings and the proposal inbox. Users may request one status or leave the filter null. Maintenance callers can opt into seeing proposed rows in broad listings.",
    start:
      'function listRow(status, requested, includeProposed) { return status !== "proposed" && (requested === null || status === requested); }',
    reference:
      'requested === null ? includeProposed || status !== "proposed" : status === requested',
    tests: [
      [["proposed", null, false], false],
      [["proposed", null, true], true],
      [["proposed", "proposed", false], true],
      [["accepted", "proposed", true], false],
      [["proposed", "accepted", true], false],
      [["informational", null, false], true],
      [["accepted", "accepted", false], true],
      [[null, null, false], true],
    ],
  },
  {
    id: "title-tombstone",
    commit: "44c83f7c619279ba4579c9619da5916546f95b88",
    title: "Caching failed memory title lookups",
    memory:
      "Only a missing object or a restricted resource should leave a negative title cache entry. Transient failures and expired credentials can recover. Discard stale results if a write changed the cache while the read was pending.",
    prompt:
      "A failed title lookup can overwrite newer cache state. Repair the negative-cache gate for Notion error codes. Each write advances the cache epoch. Preserve useful caching for known inaccessible pages.",
    start:
      'function cacheMiss(code, readEpoch, currentEpoch) { return code === "object_not_found" || code === "restricted_resource"; }',
    reference:
      'readEpoch === currentEpoch && (code === "object_not_found" || code === "restricted_resource")',
    tests: [
      [["object_not_found", 4, 4], true],
      [["restricted_resource", 0, 0], true],
      [["object_not_found", 4, 5], false],
      [["restricted_resource", 2, 8], false],
      [["unauthorized", 3, 3], false],
      [["rate_limited", 8, 8], false],
      [["internal_server_error", 6, 6], false],
    ],
  },
  {
    id: "query-scope",
    commit: "40de60e596d8919a2429fc94e060a59dc13e7d3c",
    title: "Empty inputs in fact searches",
    memory:
      "Blank entity lookups have no useful target and should stop immediately. Subject and object queries preserve literal whitespace for substring matching. Only those two lookup modes let maintenance callers deliberately enumerate an empty filter.",
    prompt:
      "Prevent an empty fact lookup from accidentally scanning a vault. Decide whether to query in subject, object or entity mode. The parser provides raw and trimmed text lengths. Maintenance tools can request an unfiltered scan.",
    start:
      "function issueQuery(mode, rawLength, trimmedLength, allowUnfiltered) { return allowUnfiltered || trimmedLength > 0; }",
    reference: 'mode === "entity" ? trimmedLength > 0 : rawLength > 0 || allowUnfiltered',
    tests: [
      [["subject", 0, 0, false], false],
      [["object", 0, 0, true], true],
      [["subject", 3, 0, false], true],
      [["object", 2, 0, false], true],
      [["entity", 5, 0, true], false],
      [["entity", 0, 0, true], false],
      [["entity", 6, 4, false], true],
      [["object", 8, 8, false], true],
      [["subject", 0, 0, true], true],
    ],
  },
  {
    id: "entity-backfill",
    commit: "45bb2f999314d2e1b649251136affbb5bd8f2aa9",
    title: "Entity links during fact merging",
    memory:
      "A duplicate fact may predate the entity registry. Backfill a missing relation when the incoming write resolves a target. Preserve any established relation so a later lookup cannot replace a curated link.",
    prompt:
      "Fix entity backfill when a duplicate fact is merged. This helper runs separately for each relation. Return the ID to write, or null for no update. Both the stored and resolved IDs are nonempty strings or null.",
    start:
      "function relationPatch(stored, resolved) { return stored === resolved ? null : resolved; }",
    reference: "stored === null ? resolved : null",
    tests: [
      [[null, "team-b"], "team-b"],
      [["team-a", "team-a"], null],
      [["team-a", "team-b"], null],
      [["person-b", "person-c"], null],
      [["person-d", null], null],
      [[null, null], null],
    ],
  },
  {
    id: "task-buckets",
    commit: "41367060148a79a1af6d0ade65e8831373104e5c",
    title: "Wake-up task bucket priority",
    memory:
      "An active task belongs in one section. A review due today or earlier takes priority over inactivity. Otherwise thirty days without edits makes a task stale, so long-neglected tasks stay visible even without review dates.",
    prompt:
      "Fix the wake-up bucket for an open task. Keep the existing inactivity threshold. Days until review is negative for a past date and null when unscheduled. Idle days count calendar days since the last edit.",
    start:
      'function taskBucket(daysUntilReview, idleDays) { return idleDays >= 30 ? "stale" : daysUntilReview !== null && daysUntilReview < 0 ? "overdue" : "active"; }',
    reference:
      'daysUntilReview !== null && daysUntilReview <= 0 ? "overdue" : idleDays >= 30 ? "stale" : "active"',
    tests: [
      [[-2, 38], "overdue"],
      [[0, 3], "overdue"],
      [[0, 65], "overdue"],
      [[1, 30], "stale"],
      [[null, 29], "active"],
      [[null, 30], "stale"],
      [[3, 8], "active"],
      [[-1, 2], "overdue"],
    ],
  },
  {
    id: "trust-advisory",
    commit: "b39179b38804e8a07ee04e8e2bad203e37b25dda",
    title: "Confidence labels in memory listings",
    memory:
      "Trust advisories call attention to measured scores below the midpoint. Unknown confidence should keep older listings unchanged. Scores at the cutoff are already healthy, and lower scores retain the existing three severity bands.",
    prompt:
      "The listing renderer is showing unnecessary trust advisories. Correct its handling of missing scores and the advisory cutoff while retaining the current wording and lower severity bands. Scores are fractions or null.",
    start:
      'function trustLabel(score) { return score > 0.5 ? null : score < 0.2 ? "very low confidence" : score < 0.4 ? "low confidence" : "moderate confidence"; }',
    reference:
      'score === null || score >= 0.5 ? null : score < 0.2 ? "very low confidence" : score < 0.4 ? "low confidence" : "moderate confidence"',
    tests: [
      [[null], null],
      [[0], "very low confidence"],
      [[0.19], "very low confidence"],
      [[0.2], "low confidence"],
      [[0.39], "low confidence"],
      [[0.4], "moderate confidence"],
      [[0.49], "moderate confidence"],
      [[0.5], null],
      [[0.91], null],
    ],
  },
  {
    id: "fact-provenance",
    commit: "32380702907382bfa451bd8cb4a543682787f5a6",
    title: "Project scope of supporting memories",
    memory:
      "An explicit fact citation must resolve to a live memory. Two scoped records need a shared project. Either side may instead be vault-wide, since unscoped knowledge is available across projects.",
    prompt:
      "Repair the scope check for an explicit fact citation. A supporting page must be a live memory with compatible project membership. The inputs describe whether each record is project-scoped and whether the project sets intersect.",
    start:
      "function canCite(liveMemory, factScoped, memoryScoped, sharesProject) { return liveMemory && sharesProject; }",
    reference: "liveMemory && (!factScoped || !memoryScoped || sharesProject)",
    tests: [
      [[true, true, true, true], true],
      [[true, true, true, false], false],
      [[true, true, false, false], true],
      [[true, false, true, false], true],
      [[true, false, false, false], true],
      [[false, true, true, true], false],
      [[false, false, false, false], false],
      [[false, true, false, false], false],
    ],
  },
  {
    id: "harm-drift",
    commit: "e1b348c1211b2b62878140fb675cf48e5bd2694a",
    title: "Memory harm in baseline comparisons",
    memory:
      "Memory harm has a stricter regression gate than averaged quality metrics. Flag any measured increase, and flag a newly reported measurement when its baseline was missing so operators review the change in coverage.",
    prompt:
      "Fix the evaluation regression check for memory harm. It should catch adverse changes across runs, including suites whose measurement coverage changes. Each rate is a fraction or null when unavailable.",
    start:
      "function harmRegressed(before, after) { return before !== null && after !== null && after > before + 0.001; }",
    reference: "after !== null && (before === null || after > before)",
    tests: [
      [[0, 0], false],
      [[0.08, 0.0801], true],
      [[0.12, 0.08], false],
      [[0.02, 0.4], true],
      [[null, 0], true],
      [[null, 0.12], true],
      [[null, null], false],
      [[0.32, null], false],
    ],
  },
  {
    id: "as-of-recall",
    commit: "edbd5ae49c1fb7d84e6b7a6089483cce19dcbb50",
    title: "Historical visibility of fact records",
    memory:
      "Historical recall includes observations through the cutoff. Invalidation takes effect on its recorded day, with the validity end as a fallback for legacy rows. Including history relaxes invalidation only, so future observations remain hidden.",
    prompt:
      "Fix historical fact recall for migrated and legacy rows. Return whether the fact was known at the cutoff and still live, unless history was requested. Dates are ordinal days. Missing dates are null. The validity end comes from the older schema.",
    start:
      "function knownAt(cutoff, observed, invalidated, validUntil, includeHistory) { return (observed === null || observed <= cutoff) && (includeHistory || invalidated === null || invalidated >= cutoff); }",
    reference:
      "(observed === null || observed <= cutoff) && (includeHistory || (invalidated === null ? validUntil === null || validUntil > cutoff : invalidated > cutoff))",
    tests: [
      [[11, 11, null, null, false], true],
      [[11, 12, null, null, true], false],
      [[11, 6, 11, null, false], false],
      [[11, 6, 10, 10, true], true],
      [[11, null, null, 10, false], false],
      [[11, null, null, 11, false], false],
      [[11, null, null, 12, false], true],
      [[11, 6, 12, 9, false], true],
      [[11, 6, 9, 12, false], false],
      [[11, null, null, null, true], true],
    ],
  },
  {
    id: "date-intent",
    commit: "f8bd4fcc2eabec6cbebae4d4ad3085d95f857f50",
    title: "Optional dates on memory edits",
    memory:
      "Updates accept an empty date as an explicit clear, just like a null value. Omitted fields leave the record untouched. Creation keeps its existing strict date validation because clearing a nonexistent date has no meaning.",
    prompt:
      "Classify a Review By field for save and update requests. Return omit, set, clear or reject. The presence flag distinguishes omission from an explicit value. The parser already rejected malformed dates, leaving only valid date strings, blank strings or null.",
    start:
      'function dateIntent(action, supplied, value) { return !supplied ? "omit" : value === null ? "clear" : "set"; }',
    reference:
      '!supplied ? "omit" : value !== null && value !== "" ? "set" : action === "update" ? "clear" : "reject"',
    tests: [
      [["update", false, null], "omit"],
      [["save", false, null], "omit"],
      [["update", true, null], "clear"],
      [["update", true, ""], "clear"],
      [["save", true, ""], "reject"],
      [["save", true, null], "reject"],
      [["save", true, "2026-09-23"], "set"],
      [["update", true, "2026-10-07"], "set"],
    ],
  },
  {
    id: "task-reuse",
    commit: "c4d1b8ce0282e690b71487b6ee5ddc0feea91bd3",
    title: "Identity of active task duplicates",
    memory:
      "Reuse an active task only when the normalized subject, entity and complete project membership agree. Overlapping projects can still represent separate assignments, while two vault-wide tasks can be identical despite sharing no project IDs.",
    prompt:
      "Repair the reuse check for an active task found by the advisory search. Honor the operator switch and prevent duplicate creation only for a structural match. Subject and entity comparisons already use normalized, nonblank values.",
    start:
      "function reuseTask(reuseEnabled, sameSubject, sameEntity, projectOverlap, sameProjects) { return reuseEnabled && sameSubject && sameEntity && projectOverlap; }",
    reference: "reuseEnabled && sameSubject && sameEntity && sameProjects",
    tests: [
      [[true, true, true, true, true], true],
      [[true, true, true, true, false], false],
      [[true, true, true, false, true], true],
      [[true, true, true, false, false], false],
      [[true, false, true, true, true], false],
      [[true, true, false, true, true], false],
      [[false, true, true, true, true], false],
      [[false, true, true, false, true], false],
    ],
  },
  {
    id: "invalidation-write",
    commit: "4d665042b42df71306928a06e5a5713b6c12a65f",
    title: "Fact invalidation after incomplete reads",
    memory:
      "Skip invalidating a confirmed archived row to preserve its audit history. When a read fails or mapping is incomplete, still record the end date. Adjusting confidence is advisory and requires a successfully hydrated fact.",
    prompt:
      "Repair the fact invalidation write plan. The initial read reports live, archived, or unavailable. Mapping may still fail for a live page. Return skip, date, or date-and-score, depending on which changes the caller should attempt.",
    start:
      'function invalidationPlan(readState, mapped) { return readState === "archived" || !mapped ? "skip" : "date-and-score"; }',
    reference:
      'readState === "archived" ? "skip" : readState === "live" && mapped ? "date-and-score" : "date"',
    tests: [
      [["live", true], "date-and-score"],
      [["live", false], "date"],
      [["archived", false], "skip"],
      [["archived", true], "skip"],
      [["unavailable", false], "date"],
    ],
  },
]
