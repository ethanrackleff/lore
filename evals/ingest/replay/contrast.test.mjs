import { createHash } from "node:crypto"
import { expect, test } from "vitest"
import { position, reviewJob, tasks } from "./contrast.mjs"
import { scoreContrast } from "./contrast-report.mjs"

test("balances the same candidate order across conditions without exposing checks", () => {
  expect(new Set(tasks.map((c) => c.prior)).size).toBe(12)
  const positions = []
  for (const c of tasks) {
    expect(c.prior).not.toBe(c.unrelated)
    expect(new Date(c.priorMerged).getTime()).toBeLessThan(Date.parse(c.opened))
    const order = [1, 2, 3].map((repeat) => position(c.issue, repeat))
    expect(new Set(order).size).toBe(2)
    positions.push(...order)
    for (const [i, letter] of order.entries()) {
      const alternatives = letter === "A" ? [c.good, c.other] : [c.other, c.good]
      for (const note of ["", "history", "unrelated"]) {
        const input = note + "\nReturn the edits as JSON."
        const { body } = reviewJob({ repeat: i + 1, body: { input } }, c)
        expect(body.input.startsWith(note + "\nReplace lines ")).toBe(true)
        expect(body.input).toContain(
          ["A", ...alternatives[0], "B", ...alternatives[1]].join("\n")
        )
        expect(body.input).toContain("JSON")
        expect(body.input).not.toContain(c.visible)
        expect(body.input).not.toContain(c.hidden)
      }
    }
  }
  expect(positions.filter((x) => x === "A")).toHaveLength(18)
  expect(positions).toHaveLength(36)
})

test("counts incomplete ballots as misses and separates compatibility from suite success", () => {
  const c = tasks[0]
  const writes = []
  const choices = []
  const checks = {}
  const grades = []
  for (const arm of ["none", "unrelated", "selected"]) {
    for (const n of [1, 2, 3]) {
      const id = [c.issue, n, arm].join("-")
      const row = {
        id,
        ms: 20,
        input: 2,
        output: 3,
        memoryId: arm === "none" ? null : arm,
      }
      writes.push(row)
      const status = n === 2 && arm === "none" ? "incomplete" : "completed"
      choices.push({ ...row, status, edits: position(c.issue, n) })
      grades.push({
        id,
        passed: n !== 1,
        failure: n === 1 ? "tests" : null,
        broken: n === 1 ? ["regression"] : [],
        missed: [],
      })
      checks[id] = ["pass", n === 3 ? "assertion" : "pass"]
    }
  }
  const data = Buffer.from(writes.map((row) => JSON.stringify(row)).join("\n"))
  const sha256 = createHash("sha256").update(data).digest("hex")
  const upstream = {
    sha256,
    diagnostics: false,
    cases: [{ issue: c.issue, red: Array(c.red).fill("test"), rows: grades }],
  }
  const focused = { sha256, results: { [c.issue]: checks } }
  const report = () => scoreContrast(data, choices, upstream, focused, [c])
  expect(report().totals.none).toMatchObject({
    visible: 3,
    both: 2,
    strict: 1,
    correct: 2,
    matched: 2,
    matchedCorrect: 2,
    invalidChoices: 1,
  })
  expect(report().totals.selected).toMatchObject({ correct: 3, matched: 2, input: 6 })
  expect(report().repairs.selected.regressions).toBe(1)
  focused.sha256 = "different"
  expect(report).toThrow("Mismatched")
  focused.sha256 = sha256
  choices[0].id = choices[1].id
  expect(report).toThrow()
})
