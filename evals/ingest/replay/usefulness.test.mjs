import { createHash } from "node:crypto"
import { expect, it } from "vitest"
import { collectPairs, comparePolicies, validateRatings } from "./usefulness.mjs"

const hash = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex")
const pair = { id: "abc", problem: "bug", note: "rule" }

it("blinds candidates and coalesces only identical questions and notes", () => {
  const job = {
    issue: 1,
    condition: "lore",
    repeat: 1,
    note: "rule",
    memoryId: "private",
  }
  const pairs = collectPairs([
    {
      tasks: [
        { issue: 1, problem: "bug", fix: "hidden" },
        { issue: 2, problem: "other" },
      ],
      jobs: [
        job,
        { ...job, condition: "ideal" },
        { ...job, repeat: 2 },
        { ...job, issue: 2 },
        { ...job, note: "different" },
        { ...job, note: null },
        { ...job, condition: "excluded", note: "hidden" },
      ],
      arms: ["lore", "ideal"],
    },
  ])
  expect(pairs).toHaveLength(3)
  expect(pairs).toContainEqual({ ...pair, id: hash(["bug", "rule"]).slice(0, 12) })
  for (const p of pairs) expect(Object.keys(p)).toEqual(["id", "problem", "note"])
})

it("requires two independent protect ratings and rejects changed or incomplete reviews", () => {
  const votes = {
    A: [["abc", "protect", "Keep explicit defaults"]],
    B: [["abc", "protect", "Preserve a configured value"]],
    C: [["abc", "repeat", "Already specified"]],
  }
  const original = hash(votes)
  const check = () => validateRatings([pair], votes, hash(votes)).get("abc")
  expect(check()).toMatchObject({ count: 2, supply: true })
  votes.B[0][1] = "adjacent"
  expect(check()).toMatchObject({ count: 1, supply: false })
  expect(() => validateRatings([pair], votes, original)).toThrow("Ratings changed")
  votes.B[0][1] = "maybe"
  expect(check).toThrow("Unknown rating")
  votes.B = []
  expect(check).toThrow("Missing")
  votes.B = [...votes.A, ...votes.A]
  expect(check).toThrow("duplicate")
})

function score(successes, regressions, input) {
  return {
    successes,
    regressions,
    input,
    output: 10,
    ms: 100,
    invalid: 0,
    collectionFailures: 0,
    timeouts: 0,
  }
}

it("keeps all three attempts together and compares every equally sized subset", () => {
  const rows = [
    { issue: 1, supply: true, none: score(0, 1, 3), always: score(2, 0, 5) },
    { issue: 2, supply: false, none: score(1, 0, 2), always: score(1, 2, 6) },
    { issue: 3, supply: false, none: score(1, 1, 4), always: score(3, 0, 8) },
  ]
  const report = comparePolicies(rows)
  expect(report.selective).toMatchObject({ successes: 4, regressions: 1, input: 11 })
  expect(report.shown.tasks).toBe(1)
  expect(report.withheld.tasks).toBe(2)
  expect(report.selectiveMinusNone.successes.wins).toBe(1)
  expect(report.selectiveMinusAlways.regressions.percentagePoints).toBeCloseTo(-100 / 9)
  expect(report.sameCount).toEqual({
    subsets: 3,
    repairsAtLeast: 2,
    regressionsAtMost: 2,
    both: 2,
  })
  expect(() => comparePolicies([...rows, rows[0]])).toThrow()
})

it("reports an empty subgroup without inventing a lift", () => {
  const result = comparePolicies([
    { issue: 1, supply: false, none: score(0, 0, 3), always: score(2, 1, 6) },
  ])
  expect(result.shown.noteMinusNone).toBeNull()
  expect(result.selective).toEqual(result.none)
  expect(result.sameCount).toMatchObject({ subsets: 1, both: 1 })
})
