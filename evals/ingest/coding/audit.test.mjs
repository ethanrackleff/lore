import { retry } from "./retry.mjs"
import { execFileSync } from "node:child_process"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { beforeAll, describe, expect, it, vi } from "vitest"
import { audit } from "./audit.mjs"
import { experiment, summarize } from "./run.mjs"
import { tasks, withExample } from "./tasks.mjs"

const usage = { inputTokens: 60, outputTokens: 18 }
const openAI = { provider: "openai", name: "gpt-5-mini-2025-08-07", reasoning: "low" }
const openAIBudget = { milliseconds: 90000, outputTokens: 768 }
async function fakeRun(faults = false, cases = tasks) {
  const agent = {
    identity: { name: "offline", digest: "a".repeat(64) },
    async next(input, canSearch) {
      const t = tasks.find((t) => t.start === input.file)
      if (canSearch) return { ...usage, query: t.title }
      if (faults && !input.note) throw Error("Offline")
      if (faults && input.note.text !== t.memory)
        return { ...usage, error: "invalid_action" }
      const correct = input.search || input.note?.text === t.memory
      return { ...usage, expression: correct ? t.reference : "null" }
    },
  }
  return experiment({
    tasks: cases,
    agent,
    seed: "independent-check",
    search: async (query) => {
      if (faults) throw Error("No search")
      return tasks.find((t) => t.title === query)
    },
  })
}

let saved
beforeAll(async () => {
  saved = JSON.parse(JSON.stringify(await fakeRun()))
})

describe("offline coding audit", () => {
  it("checks a pinned OpenAI identity without a digest or generation seed", () => {
    const report = { ...saved, model: openAI, budget: openAIBudget }
    expect(audit(report)).toEqual(audit(saved))
    expect(() => audit({ ...report, budget: saved.budget })).toThrow("Budget mismatch")
    expect(() => audit({ ...saved, budget: openAIBudget })).toThrow("Budget mismatch")
    expect(() => audit({ ...report, orderSeed: undefined })).toThrow()
    for (const model of [
      { ...openAI, digest: saved.model.digest },
      { ...openAI, name: "gpt-5-mini" },
      { ...openAI, name: "unknown-2025-08-07" },
      { ...openAI, reasoning: "high" },
      { ...openAI, provider: "unknown" },
    ])
      expect(() => audit({ ...report, model })).toThrow()
    expect(() =>
      audit({ ...saved, model: { ...saved.model, provider: "openai" } })
    ).toThrow()
  })

  it("keeps the provider, model and reasoning fixed across retries", async () => {
    const local = await fakeRun(true)
    const report = { ...local, model: openAI, budget: openAIBudget }
    const next = vi.fn(async () => ({ ...usage, expression: "null" }))
    for (const identity of [
      local.model,
      { ...openAI, provider: "other" },
      { ...openAI, name: "gpt-5.4-mini-2026-03-17" },
      { ...openAI, reasoning: "high" },
      { ...openAI, digest: local.model.digest },
    ])
      await expect(retry(report, { identity, next })).rejects.toThrow("Model changed")
    await expect(retry(local, { identity: openAI, next })).rejects.toThrow(
      "Model changed"
    )
    expect(next).not.toHaveBeenCalled()
    const recovered = await retry(report, { identity: { ...openAI }, next })
    expect(next).toHaveBeenCalledTimes(48)
    expect(recovered.model).toEqual(openAI)
    expect(audit(recovered).errors).toBe(0)
  })

  it("allows a search to exhaust only the applicable provider's generation budget", () => {
    const report = structuredClone(saved)
    const row = report.rows.find((r) => r.condition === "optional")
    delete row.expression
    delete row.failed
    delete row.regressions
    Object.assign(row, { turns: 1, pass: false, failure: "incomplete" })
    const replay = (remaining, hosted) => {
      row.outputTokens = openAIBudget.outputTokens - remaining
      report.summary = summarize(report.rows)
      return audit(hosted ? { ...report, model: openAI, budget: openAIBudget } : report)
    }
    expect(replay(15, true).submissions).toBe(95)
    expect(() => replay(16, true)).toThrow("turn count")
    expect(() => replay(15, false)).toThrow("turn count")
    expect(replay(0, false).submissions).toBe(95)
  })

  it("binds the example flag to every reproduction and preserves the standard run", async () => {
    const report = await fakeRun(false, withExample())
    expect(report.tasksHash).not.toBe(saved.tasksHash)
    expect(report.promptHash).toBe(saved.promptHash)
    expect(report.optionalPromptHash).toBe(saved.optionalPromptHash)
    expect(() => audit(report)).toThrow("Task hash mismatch")
    report.example = true
    expect(audit(report)).toEqual(audit(saved))
    expect(() => audit({ ...saved, example: true })).toThrow("Task hash mismatch")
    expect(() => audit({ ...saved, example: false })).toThrow("Invalid example flag")
    report.rows[0].startHash = saved.rows[0].startHash
    expect(() => audit(report)).toThrow("start hash")
  })

  it("replays a report from the command line without a provider", () => {
    const directory = mkdtempSync(join(tmpdir(), "lore-audit-"))
    try {
      const path = join(directory, "fake.json")
      writeFileSync(path, JSON.stringify(saved))
      const stdout = execFileSync(
        process.execPath,
        [fileURLToPath(new URL("./audit.mjs", import.meta.url)), path],
        { encoding: "utf8" }
      )
      expect(JSON.parse(stdout)).toEqual({
        tasks: 24,
        trials: 96,
        submissions: 96,
        errors: 0,
        passes: { none: 0, irrelevant: 0, relevant: 24, optional: 24 },
        searches: 24,
        relevantReturned: 24,
        primary: { gains: 24, losses: 0, unscored: 0, exactTwoSidedP: 2 / 2 ** 24 },
      })
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  })

  it("retries only infrastructure failures on the identical model", async () => {
    const report = await fakeRun(true)
    let calls = 0
    const agent = {
      identity: report.model,
      async next(input) {
        calls++
        return {
          ...usage,
          expression: tasks.find((t) => t.start === input.file).reference,
        }
      },
    }
    await expect(
      retry(report, { ...agent, identity: { ...agent.identity, digest: "9".repeat(64) } })
    ).rejects.toThrow("Model changed")
    const recovered = await retry(report, agent)
    expect(calls).toBe(48)
    for (const [i, row] of report.rows.entries()) {
      if (row.error) expect(recovered.rows[i].pass).toBe(true)
      else expect(recovered.rows[i]).toEqual(row)
    }
    expect(audit(recovered).errors).toBe(0)
  })
  it("distinguishes execution failures from missing submissions", async () => {
    const report = await fakeRun(true)
    expect(audit(report)).toMatchObject({
      errors: 48,
      submissions: 24,
      primary: { gains: 24, unscored: 0 },
    })
    report.rows.find((r) => r.condition === "none").inputTokens = 12
    expect(() => audit(report)).toThrow()
  })

  it.each([
    ["task hash", (r) => (r.tasksHash = "wrong")],
    ["protocol", (r) => (r.promptHash = "wrong")],
    ["search protocol", (r) => (r.optionalPromptHash = r.promptHash)],
    ["budget", (r) => r.budget.seed++],
    ["model digest", (r) => (r.model.digest = "unverified")],
    ["coverage", (r) => r.rows.pop()],
    ["repeated arm", (r) => (r.rows[1] = r.rows[0])],
    ["order seed", (r) => (r.orderSeed = "changed")],
    ["order", (r) => r.rows.reverse()],
    ["starter", (r) => (r.rows[0].startHash = "wrong")],
    [
      "injection",
      (r) =>
        (r.rows.find((row) => row.condition === "irrelevant").injected = tasks[0].id),
    ],
    [
      "search result",
      (r) => (r.rows.find((row) => row.condition === "optional").returned = "missing"),
    ],
    ["elapsed time", (r) => (r.rows[0].elapsedMs = -1)],
    ["token count", (r) => (r.rows[0].inputTokens = 0.1)],
    ["generation limit", (r) => (r.rows[0].outputTokens = r.budget.outputTokens + 1)],
    ["extra turn", (r) => (r.rows.find((row) => row.condition === "none").turns = 2)],
    ["pass count", (r) => r.summary.byCondition.relevant.passes--],
    ["usage totals", (r) => r.summary.byCondition.none.inputTokens++],
    ["search count", (r) => r.summary.searches--],
    ["paired gain", (r) => r.summary.comparisons[1].gains.pop()],
    ["paired probability", (r) => (r.summary.comparisons[1].exactTwoSidedP = 1)],
  ])("rejects changes to %s", (_name, mutate) => {
    const report = structuredClone(saved)
    mutate(report)
    expect(() => audit(report)).toThrow()
  })

  it.each([
    ["expression", "false"],
    ["pass", false],
    ["failure", "wrong_result"],
    ["failed", [0]],
    ["regressions", [0]],
  ])("replays %s even when summary counts agree", (field, value) => {
    const report = structuredClone(saved)
    report.rows.find((row) => row.condition === "relevant")[field] = value
    report.summary = summarize(report.rows)
    expect(() => audit(report)).toThrow(/replay/)
  })
})
