import { createHash } from "node:crypto"
import { expect, it } from "vitest"
import { summarize } from "./report.mjs"

function fixture() {
  const cases = [1, 2].map((issue) => ({ issue, prior: 10, red: 1 }))
  const trace = cases.map(({ issue }) => ({
    issue,
    ideal: 10,
    eligible: [10, 11],
    ranked: issue === 1 ? [10] : [11, 10],
    selected: issue === 1 ? 10 : 11,
    memoryId: issue === 1 ? "A" : "B",
    idealId: "A",
  }))
  const answers = []
  const grades = { diagnostics: false, cases: [] }
  for (const { issue, memoryId } of trace) {
    const rows = []
    for (const n of [1, 2, 3]) {
      for (const [arm, note] of Object.entries({
        none: null,
        lore: memoryId,
        ideal: "A",
      })) {
        const id = [issue, n, arm].join("-")
        const reusedFrom = arm === "ideal" && issue === 1 ? "1-" + n + "-lore" : null
        answers.push({
          id,
          memoryId: note,
          promptHash: "hash-" + note,
          reusedFrom,
          ms: 5,
          input: 3,
          output: 2,
        })
        const passed = issue === 1 ? arm !== "none" : arm !== "lore"
        rows.push({
          id,
          passed,
          failure: passed ? null : "tests",
          missed: passed ? [] : ["bug"],
          broken: [],
        })
      }
    }
    grades.cases.push({ issue, red: ["bug"], rows })
  }
  function report() {
    const data = Buffer.from(answers.map((r) => JSON.stringify(r)).join("\n") + "\n")
    grades.sha256 = createHash("sha256").update(data).digest("hex")
    return summarize(data, grades, { trace }, cases)
  }
  return { answers, grades, trace, report }
}

it("resamples distinct issues and counts repeated prompts once in actual usage", () => {
  const { report } = fixture()
  const result = report()
  expect(result.paired.loreMinusNone).toEqual({
    wins: 1,
    ties: 0,
    losses: 1,
    percentagePoints: 0,
    ci95: [-100, 100],
  })
  expect(result.paired.idealMinusNone).toMatchObject({
    wins: 1,
    ties: 1,
    percentagePoints: 50,
    ci95: [0, 100],
  })
  expect(result.issues.map((r) => r.rank)).toEqual([1, 2])
  expect(result.conditions.ideal).toMatchObject({
    requests: 6,
    successes: 6,
    reused: 3,
    ms: 30,
  })
  expect(result.actual).toEqual({ requests: 15, input: 45, output: 30, ms: 75 })
  expect(report()).toEqual(result)
})

it("separates fixes with regressions, malformed answers, and timeouts", () => {
  const { report, grades } = fixture()
  const rows = grades.cases[0].rows.filter((r) => r.id.endsWith("-none"))
  Object.assign(rows[0], { missed: [], broken: ["a", "b"] })
  rows[1].failure = "syntax"
  rows[2].failure = "timeout"
  expect(report().conditions.none).toMatchObject({
    successes: 3,
    repaired: 4,
    regressions: 1,
    invalid: 1,
    timeouts: 1,
  })
})

it("rejects tampered, missing, cross-repeat and duplicate data", () => {
  expect(() => summarize("changed", { sha256: "incorrect" })).toThrow("digest")
  for (const change of [
    ({ answers }) => answers.pop(),
    ({ grades }) => grades.cases[0].rows.pop(),
    ({ answers }) => (answers[0].id = "1-4-none"),
    ({ trace }) => (trace[1].issue = 1),
    ({ answers }) => (answers[2].reusedFrom = "1-2-lore"),
    ({ answers }) => (answers[2].promptHash = "other"),
  ]) {
    const data = fixture()
    change(data)
    expect(data.report).toThrow()
  }
})
