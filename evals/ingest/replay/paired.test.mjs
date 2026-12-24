import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, it, vi } from "vitest"
import { groups, auditPaired, runPaired } from "./paired.mjs"
import { cases as pilot } from "./click.mjs"
import { decisions as existing } from "./vault.mjs"
import study from "./study.json"

const jobs = [1, 2, 3].flatMap((repeat) =>
  ["none", "lore", "ideal"].map((condition) => ({
    id: "42-" + repeat + "-" + condition,
    issue: 42,
    repeat,
    promptHash: condition === "none" ? "a" : "b",
    memoryId: condition === "none" ? null : "id",
  }))
)

it("keeps the expanded targets separate from the pilot and all source PRs", () => {
  const prior = [...existing, ...study.decisions]
  expect(study.cases).toHaveLength(24)
  expect(new Set(study.cases.map((c) => c.issue)).size).toBe(24)
  for (const c of study.cases) {
    expect(pilot.some((p) => p.pr === c.pr || p.issue === c.issue)).toBe(false)
    expect(prior.some((p) => p.pr === c.pr || p.sha === c.fix)).toBe(false)
    const ref = prior.find((p) => p.pr === c.prior)
    expect(ref.sha).toBe(c.memory)
    expect(Date.parse(ref.date)).toBeLessThan(Date.parse(c.opened))
    expect(c.red).toBeGreaterThan(0)
  }
})
it("pairs identical prompts only within a repeat and resumes completed calls exactly once", async () => {
  const dir = mkdtempSync(join(tmpdir(), "click-pair-"))
  try {
    expect(groups(jobs)).toHaveLength(6)
    const file = join(dir, "answers")
    const generate = vi.fn(async (j) => ({ ...j, edits: [] }))
    generate.mockRejectedValueOnce(Error("network"))
    await expect(runPaired(jobs, file, false, generate)).rejects.toThrow("network")
    await runPaired(jobs, file, true, generate)
    expect(generate).toHaveBeenCalledTimes(7)
    const data = readFileSync(file, "utf8")
      .trim()
      .split("\n")
      .map((s) => JSON.parse(s))
    expect(data).toHaveLength(9)
    expect(data.filter((r) => r.reusedFrom)).toHaveLength(3)
    data[2].edits.push({})
    writeFileSync(file, data.map((r) => JSON.stringify(r)).join("\n"))
    expect(() => auditPaired(jobs, file)).toThrow()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
