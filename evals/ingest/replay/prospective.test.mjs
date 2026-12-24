import { createHash } from "node:crypto"
import { expect, it } from "vitest"
import { prospectiveReport, verifySelection } from "./prospective.mjs"
import manifest from "./prospective.json"
import ballot from "./prospective-ratings.json"
import { selectHistory, terms } from "./vault.mjs"

it("locks the screened reports, decisions and issue order before coding", () => {
  verifySelection(manifest, ballot)
  expect(ballot.pool).toHaveLength(26)
  expect(ballot.matches).toHaveLength(23)
  const changed = structuredClone(ballot)
  changed.ratings.A[0][1] = "altered"
  expect(() => verifySelection(manifest, changed)).toThrow("after review")
  const edited = structuredClone(manifest)
  edited.cases[0].problem += " See the solution."
  expect(() => verifySelection(edited, ballot)).toThrow("Changed task")
  expect(() => verifySelection({ ...manifest, excluded: {} }, ballot)).toThrow()
})

it("retrieves from eligible history without a hand-picked alternative", () => {
  const problem = "Restore standard output capture"
  const hits = Object.fromEntries(
    terms(problem).map((q) => [q, [{ id: "new" }, { id: "old" }]])
  )
  const eligible = new Map([["old", 123]])
  const { notes, trace } = selectHistory({ issue: 42, problem }, hits, eligible)
  expect(notes.lore.id).toBe("old")
  expect(notes.ideal).toBeNull()
  expect(trace.selected).toBe(123)
})

it("scores all paired attempts and applies the frozen choice once per issue", () => {
  const cases = [
    { issue: 1, id: "x", red: 1 },
    { issue: 2, id: "y", red: 1 },
  ]
  const selected = new Map([
    [1, { id: "A" }],
    [2, { id: "B" }],
  ])
  const votes = new Map([
    ["x", { supply: true }],
    ["y", { supply: false }],
  ])
  const answers = []
  const reports = cases.map(({ issue }) => {
    const rows = []
    for (const arm of ["none", "lore"])
      for (let i = 1; i <= 3; i++) {
        const id = [issue, i, arm].join("-")
        const memoryId = arm === "none" ? null : selected.get(issue).id
        const passed = (issue === 1) === (arm === "lore")
        answers.push({ id, memoryId, ms: 10, input: 2, output: 5 })
        rows.push({
          id,
          passed,
          failure: passed ? null : "tests",
          missed: [],
          broken: passed ? [] : ["regression"],
        })
      }
    return { issue, red: ["bug"], rows }
  })
  const data = Buffer.from(answers.map((row) => JSON.stringify(row)).join("\n") + "\n")
  const grades = {
    sha256: createHash("sha256").update(data).digest("hex"),
    diagnostics: false,
    cases: reports,
  }
  const report = () => prospectiveReport(data, grades, { cases, selected, votes })
  expect(report().actual.requests).toBe(12)
  expect(report().selective).toMatchObject({ successes: 6, regressions: 0 })
  expect(report().always).toMatchObject({ successes: 3, regressions: 3 })
  selected.set(1, { id: "other" })
  expect(report).toThrow()
})
