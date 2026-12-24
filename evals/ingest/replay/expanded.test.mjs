import { readFileSync } from "node:fs"
import { createHash } from "node:crypto"
import { expect, test } from "vitest"
import { decisions } from "./vault.mjs"
import { expandedRankings, expandedReport } from "./expanded.mjs"

const read = (name) => JSON.parse(readFileSync(new URL(name, import.meta.url)))
const selection = read("expanded-selection.json")
const manifest = read("expanded.json")
const history = [...decisions, ...read("study.json").decisions, ...selection.history]

test("expanded sample reproduces Lore ranking from the public records in vault order", () => {
  const rows = manifest.inventoryOrder.map((pr) => {
    const { title, synopsis, sha } = history.find((d) => d.pr === pr)
    return {
      id: String(pr),
      pr,
      title,
      synopsis,
      keywords: "pallets/click#" + pr + " " + sha,
    }
  })
  expect(new Set(rows.map((r) => r.id)).size).toBe(history.length)
  const rankings = expandedRankings(rows)
  expect(rankings).toEqual(manifest.rankings)
  expect(
    rankings.filter(({ rank }, i) => selection.reports[i].choices.includes(rank[0]))
  ).toHaveLength(10)
})

test("separates ordinary and targeted issues and counts incomplete edits as failures", () => {
  const tasks = manifest.cases
  const assigned = new Map()
  const answers = []
  const cases = tasks.map(({ issue, group, red }) => {
    assigned.set(issue, { none: null, unrelated: "a", selected: "b" })
    const rows = []
    for (const arm of ["none", "unrelated", "selected"])
      for (const repeat of [1, 2, 3]) {
        const id = [issue, repeat, arm].join("-")
        const invalid = arm === "selected" && group === "ordinary" && repeat === 1
        const broken = arm === "unrelated" && group === "targeted" && repeat === 2
        answers.push({
          id,
          memoryId: assigned.get(issue)[arm],
          input: 3,
          output: 5,
          ms: 25,
          status: invalid ? "incomplete" : "completed",
        })
        rows.push({
          id,
          passed: !invalid && !broken,
          failure: invalid ? "invalid_response" : broken ? "tests" : null,
          missed: [],
          broken: broken ? ["check"] : [],
        })
      }
    return { issue, rows, red: Array(red).fill("red") }
  })
  const data = Buffer.from(answers.map((r) => JSON.stringify(r)).join("\n"))
  const grades = {
    sha256: createHash("sha256").update(data).digest("hex"),
    cases,
    diagnostics: false,
  }
  const batch = { tasks, assigned, fingerprint: "fixture" }
  const { samples } = expandedReport(data, grades, batch)
  expect(samples.ordinary.totals.selected).toMatchObject({
    attempts: 15,
    clean: 10,
    incomplete: 5,
    invalid: 5,
    regressed: 0,
    input: 45,
  })
  expect(samples.targeted.totals.unrelated).toMatchObject({
    attempts: 18,
    clean: 12,
    invalid: 0,
    regressed: 6,
    ms: 450,
  })
  expect(samples.targeted.vsUnrelated.wins).toBe(6)
  expect(() => expandedReport(data, { ...grades, sha256: "bad" }, batch)).toThrow(
    /digest/
  )
})
