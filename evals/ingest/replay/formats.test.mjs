import { createHash } from "node:crypto"
import { expect, it } from "vitest"
import { checkTargets, formatReport, formats, notesFor } from "./formats.mjs"
import manifest from "./formats.json"
import drafts from "./memory-drafts.json"
import { decisions } from "./vault.mjs"
import study from "./study.json"

it("separates calibration, test targets and earlier memories", () => {
  checkTargets(manifest)
  expect(manifest.calibration).toHaveLength(6)
  expect(manifest.cases).toHaveLength(20)
  expect(manifest.cases.filter((c) => c.reportKind === "pull")).toHaveLength(8)
  const refs = [...decisions, ...study.decisions]
  for (const c of manifest.cases) {
    expect(c.unrelated).not.toBe(c.prior)
    expect(refs.find((d) => d.pr === c.prior).sha).toBe(c.memory)
    for (const pr of [c.prior, c.unrelated])
      expect(Date.parse(refs.find((d) => d.pr === pr).date)).toBeLessThan(
        Date.parse(c.opened)
      )
  }
  for (const collision of [
    manifest.calibration[0],
    manifest.cases[0],
    study.cases[0],
    { issue: decisions[0].pr },
  ]) {
    expect(() =>
      checkTargets({ ...manifest, cases: [...manifest.cases, collision] })
    ).toThrow("Repeated target")
  }
})

it("changes only field labels and line breaks between equal-fact conditions", () => {
  const original = { id: "private-page", synopsis: "Previously approved synopsis" }
  const other = { id: "separate-page", memory: drafts[1] }
  const notes = notesFor(original, drafts[0], other)
  expect(Object.keys(notes)).toEqual(formats)
  expect(notes.none).toBeNull()
  expect(notes.original).toEqual(original)
  expect(notes.unrelated.id).toBe(other.id)
  expect(notes.unrelated.synopsis).toContain(other.memory.example)
  expect(notes.structured.id).toBe(notes.prose.id)
  const stripped = notes.structured.synopsis
    .split("\n")
    .map((line) => line.replace(/^(Choice|When|Preserve|Example|Reason) — /, ""))
  expect(stripped).toHaveLength(5)
  expect(stripped.join(" ")).toBe(notes.prose.synopsis)
  for (const note of [notes.structured, notes.prose, notes.unrelated]) {
    expect(note.synopsis).not.toMatch(/private-page|separate-page|https:|#L\d/)
  }
  expect(() => notesFor(original, drafts[0], { ...other, id: original.id })).toThrow()
})

it("pairs gains by task and validates the memory attached to each attempt", () => {
  const tasks = [{ issue: 42, prior: 10, unrelated: 11, red: 1 }]
  const ids = { none: null, unrelated: "B", original: "A", prose: "A", structured: "A" }
  const assigned = new Map([[42, ids]])
  const rows = []
  const answers = []
  for (const arm of formats) {
    for (let n = 1; n <= 3; n++) {
      const id = [42, n, arm].join("-")
      const passed = arm === "structured" || (arm === "prose" && n < 3)
      answers.push({ id, memoryId: ids[arm], input: 4, output: 2, ms: 100 })
      rows.push({
        id,
        passed,
        failure: passed ? null : "tests",
        missed: passed ? [] : ["bug"],
        broken: arm === "none" && n === 1 ? ["existing"] : [],
      })
    }
  }
  const data = answers.map((a) => JSON.stringify(a)).join("\n")
  const grades = {
    sha256: createHash("sha256").update(data).digest("hex"),
    diagnostics: false,
    cases: [{ issue: 42, red: ["bug"], rows }],
  }
  const report = () => formatReport(data, grades, { tasks, assigned }, false)
  const result = report()
  expect(result.conditions.structured.successes).toBe(3)
  expect(result.paired.structuredMinusProse.percentagePoints).toBeCloseTo(100 / 3)
  expect(result.paired.structuredMinusOriginal.wins).toBe(1)
  expect(result.paired.structuredMinusUnrelated.wins).toBe(1)
  expect(result.regressionIncreaseOverNone).toMatchObject({ more: 0, ties: 0, fewer: 1 })
  expect(result.regressionIncreaseOverNone.percentagePoints).toBeCloseTo(-100 / 3)
  expect(result.actual.requests).toBe(15)
  ids.structured = "B"
  expect(report).toThrow()
})
