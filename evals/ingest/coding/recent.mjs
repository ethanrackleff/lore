export const recent = [
  {
    id: "search-warning",
    commit: "72498978ba50a366f58e96481584216a4765b989",
    title: "Capped search result diagnostics",
    memory:
      "Filters run after the upstream result cap, so even zero visible rows can hide more hits. Terminal searches always warn at the cap. JSON exposes the cap as a field and must stay parseable.",
    prompt:
      "Fix the search warning predicate. A user who sees no rows can still have partial search results. Preserve CLI output conventions.",
    start:
      "function shouldWarn(json, capped, rows) { return !json && capped && rows > 0; }",
    reference: "!json && capped",
    tests: [
      [[false, true, 0], true],
      [[false, true, 2], true],
      [[false, false, 0], false],
      [[false, false, 3], false],
      [[true, true, 0], false],
      [[true, true, 4], false],
      [[true, false, 0], false],
      [[true, false, 4], false],
    ],
  },
  {
    id: "publish-replay",
    commit: "95c3558b5e9ccdbc6a6f5e253c0f58b008ad2291",
    title: "Retrying the registry publish workflow",
    memory:
      "Registry replays must succeed when the release is already present. Verify the package against the tag first, even on reruns. A published version skips installation, build and publication.",
    prompt:
      "An already published version can cause the release job to fail on rerun. Return 'skip' when appropriate, keeping the other release stages intact.",
    start:
      "function release(tagMatches, published, built) { return !tagMatches ? 'error' : built ? 'publish' : 'build'; }",
    reference: "!tagMatches ? 'error' : published ? 'skip' : built ? 'publish' : 'build'",
    tests: [
      [[false, true, true], "error"],
      [[false, false, false], "error"],
      [[true, true, false], "skip"],
      [[true, true, true], "skip"],
      [[true, false, true], "publish"],
      [[true, false, false], "build"],
    ],
  },
  {
    id: "fact-cache",
    commit: "a2cdee9ff97ccfdba248883d3974501ded3b8319",
    title: "Fact invalidation cache refresh",
    memory:
      "Older invalidation implementations return no status after a successful write. Treat missing status as success. An archived row reports a skip without changing the database, so its cache stays valid.",
    prompt:
      "Only refresh the fact cache after an effective invalidation. An invalidation returns 'invalidated', 'skipped-archived' or a legacy null status. Failed requests should leave the cache alone.",
    start: "function refreshCache(failed, status) { return !failed; }",
    reference: "!failed && status !== 'skipped-archived'",
    tests: [
      [[false, null], true],
      [[true, null], false],
      [[false, "skipped-archived"], false],
      [[false, "invalidated"], true],
      [[true, "invalidated"], false],
      [[true, "skipped-archived"], false],
    ],
  },
  {
    id: "output-count",
    commit: "bb1289f72fa81e665d15b74f2f618f030a084cdb",
    title: "Wake-up cost ledger counts",
    memory:
      "The ledger distinguishes an observed empty wake-up from an unknown count. Reported zero is intentional. Only safe nonnegative integer counts are measurements, and missing or invalid values are omitted.",
    prompt:
      "Fix the wake-up cost ledger to stop dropping empty output counts. The collector receives a number or null and should retain only valid row counts. safeInteger was computed upstream.",
    start:
      "function recordCount(value, safeInteger) { return safeInteger && value > 0; }",
    reference: "safeInteger && value >= 0",
    tests: [
      [[0, true], true],
      [[9, true], true],
      [[-1, true], false],
      [[null, false], false],
      [[0.4, false], false],
      [[1e20, false], false],
    ],
  },
  {
    id: "relation-merge",
    commit: "44fee134214ca9fc31b3b7e06bb8b5dd38d197d4",
    title: "Entity merge relation ordering",
    memory:
      "Fact links can contain multiple entities. Replace losing links in any position and retain unrelated ones in original order. Only the first occurrence of the winning entity survives, including links rewritten from the loser.",
    prompt:
      "Map one link during an entity merge. Rewrite 'loser' to 'winner' and return null for redundant links. Other IDs are ordinary links. winnerSeen tracks whether the output already has the winner.",
    start: "function repoint(id, winnerSeen) { return id === 'loser' ? 'winner' : id; }",
    reference: "id === 'winner' || id === 'loser' ? (winnerSeen ? null : 'winner') : id",
    tests: [
      [["loser", true], null],
      [["winner", true], null],
      [["other", true], "other"],
      [["loser", false], "winner"],
      [["winner", false], "winner"],
      [["third", false], "third"],
    ],
  },
  {
    id: "staging-host",
    commit: "d4471fb630a2ddde97c7bcb736789b71e6817af4",
    title: "Staging clients and relation URLs",
    memory:
      "Only RunTool batch creates derive relation URLs. Unsupported hosts must fail closed for that feature, because guessing a production URL can link the wrong workspace. Other clients can still initialize on staging.",
    prompt:
      "Fix startup on custom and staging hosts without allowing unsafe relation URLs. Return whether a validly configured client can initialize. A verified host supports all modes.",
    start:
      "function canInitialize(hostVerified, runTool, batchCreates) { return hostVerified; }",
    reference: "hostVerified || !(runTool && batchCreates)",
    tests: [
      [[true, true, true], true],
      [[false, false, false], true],
      [[false, true, false], true],
      [[false, true, true], false],
      [[true, false, false], true],
      [[true, true, false], true],
      [[false, false, true], true],
    ],
  },
  {
    id: "locked-union",
    commit: "1a7484098f023563150dfc2b8f9a066f4a0f8f18",
    title: "Concurrent project relation unions",
    memory:
      "An existing project link can skip locking. A possible addition needs the entity lock and a fresh read since another writer might already have persisted that link. Skip the update if the refreshed state contains it.",
    prompt:
      "Avoid redundant project relation writes when two callers add the same ID. Choose the next action ('skip', 'lock' or 'write'). freshHasId is meaningful only after acquiring the lock.",
    start:
      "function unionAction(cachedHasId, locked, freshHasId) { return cachedHasId ? 'skip' : locked ? 'write' : 'lock'; }",
    reference: "cachedHasId ? 'skip' : !locked ? 'lock' : freshHasId ? 'skip' : 'write'",
    tests: [
      [[true, false, false], "skip"],
      [[true, false, true], "skip"],
      [[false, false, true], "lock"],
      [[false, false, false], "lock"],
      [[false, true, true], "skip"],
      [[false, true, false], "write"],
    ],
  },
  {
    id: "tool-error",
    commit: "b73d9aa8c0d1e3b59b8aa521e1a2a2fad7db167d",
    title: "Wake-up error response metadata",
    memory:
      "The shared tool error handler recognizes typed failures and preserves their retry metadata. Pass the original error through on every failure. Wrapping even an ordinary error discards useful identity and stack information.",
    prompt:
      "Route wake-up failures so callers can receive retry metadata from typed errors. Return 'original' for direct forwarding, 'wrap' to add context, or 'ok' on success.",
    start: "function errorRoute(failed, typed) { return failed ? 'wrap' : 'ok'; }",
    reference: "failed ? 'original' : 'ok'",
    tests: [
      [[false, false], "ok"],
      [[false, true], "ok"],
      [[true, false], "original"],
      [[true, true], "original"],
      [[true, null], "original"],
    ],
  },
]
