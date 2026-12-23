import { describe, expect, it } from "vitest"
import { assess, evaluate, manifest, holdout } from "./quality.mjs"
import { compact, localAgent, replay, run, summarize } from "./maintenance.mjs"
import { tasks, checkPatch, workspace } from "./tasks.mjs"

describe("engineering memory evaluation", () => {
  it("freezes distinct public cases outside the development example", () => {
    const { cases } = manifest
    expect(cases.map((c) => c.pr)).not.toContain(936)
    expect(new Set(cases.map((c) => c.pr)).size).toBe(20)
    for (const [label, n] of Object.entries({ decision: 10, routine: 5, ambiguous: 5 }))
      expect(cases.filter((c) => c.label === label)).toHaveLength(n)
    for (const c of cases) {
      expect(c.mergeSha).toMatch(/^[a-f0-9]{40}$/)
      expect(c.contentHash).toMatch(/^[a-f0-9]{64}$/)
      expect(c.descriptionSha256).toMatch(/^[a-f0-9]{64}$/)
      expect(c.url).toBe("https://github.com/makenotion/lore/pull/" + c.pr)
      expect(Date.parse(c.updatedAt)).toBeGreaterThanOrEqual(Date.parse(c.mergedAt))
    }
  })

  it("keeps the twelve unseen reviews outside development and the demo", () => {
    const used = new Set([936, ...manifest.cases.map((r) => r.pr)])
    expect(holdout.cases).toHaveLength(12)
    for (const row of holdout.cases) {
      expect(used.has(row.pr)).toBe(false)
      used.add(row.pr)
      expect(row.contentHash).toMatch(/^[0-9a-f]{64}$/)
    }
    expect(holdout.cases.filter((r) => r.label === "decision")).toHaveLength(6)
  })
  it("separates proposals from valid decisions, flags drift and stops at an operational failure", () => {
    const preview = (row) => ({
      version: 1,
      mode: "dry_run",
      inventory: "unchecked",
      outcome: "preview",
      source: row,
      reasons: [],
      candidate: {
        choice: "x",
        reason: "y",
        citations: [{ url: row.url, excerpt: "do not retain" }],
      },
    })
    const result = evaluate(manifest.cases, preview)
    expect(result).toMatchObject({
      complete: true,
      proposalsPendingReview: 10,
      falsePositives: 10,
    })
    expect(JSON.stringify(result)).not.toContain("do not retain")
    const item = manifest.cases[0]
    expect(assess(item, preview({ ...item, contentHash: "changed" })).verdict).toBe(
      "source_changed"
    )
    expect(
      evaluate(manifest.cases, () => ({
        outcome: "error",
        reasons: ["github_rate_limited"],
      })).rows
    ).toHaveLength(1)
  })

  it("counts rejected extractions separately from sensitive abstentions", () => {
    const result = evaluate(manifest.cases.slice(0, 2), (row) => ({
      version: 1,
      mode: "dry_run",
      inventory: "unchecked",
      ...(row === manifest.cases[0]
        ? { source: row, outcome: "error", reasons: ["invalid_citation"] }
        : { source: null, outcome: "skipped", reasons: ["sensitive_source"] }),
    }))
    expect(result).toMatchObject({
      complete: false,
      errors: 1,
      unverifiedAbstentions: 1,
      proposalsPendingReview: 0,
    })
  })

  it("rejects omitted diagnostics, dropped JSON flags, and non-edits", () => {
    const cap = tasks[0]
    const file = workspace(cap)
    expect(checkPatch(cap, file.rules).failure).toBe("not_simplified")
    const rules = compact(file)
    expect(checkPatch(cap, rules).pass).toBe(true)
    expect(
      checkPatch(cap, [
        ["00*", "quiet"],
        ["01*", "warn"],
        ["10*", '{"capped":false}'],
        ["11*", '{"capped":true}'],
      ])
    ).toEqual({ pass: true })
    expect(checkPatch(cap, [["*", "quiet"]]).failure).toBe("invalid_pattern")
    for (const [pattern, value] of [
      ["011", "quiet"],
      ["001", "warn"],
      ["111", "{}"],
      ["101", "{}"],
    ]) {
      expect(checkPatch(cap, [[pattern, value], ...rules])).toMatchObject({
        pass: false,
        failure: "behavior_changed",
        failedInputs: [pattern],
      })
    }
  })

  it("round-trips all three conditions through the structured Ollama response format", async () => {
    const model = await localAgent("local-fixture", async (url, options) => {
      expect(options.redirect).toBe("error")
      if (url.endsWith("/status")) return Response.json({ cloud: { disabled: true } })
      if (url.endsWith("/tags"))
        return Response.json({
          models: [{ name: "local-fixture:latest", digest: "a".repeat(64) }],
        })
      expect(url).toBe("http://127.0.0.1:11434/api/chat")
      const request = JSON.parse(options.body)
      expect(request.stream).toBe(false)
      const input = JSON.parse(request.messages[1].content)
      expect(request.format.properties.action.enum).toEqual(input.tools)
      const action = { id: "", rules: [], ...(await replay.next(input)) }
      expect(Object.keys(action).sort()).toEqual([...request.format.required].sort())
      return Response.json({ done: true, message: { content: JSON.stringify(action) } })
    })
    const report = await run("936", model)
    expect(report.summary.passes).toEqual({ none: 6, empty: 6, approved: 6 })
    expect(report.rows.filter((r) => r.opened)).toHaveLength(6)
  })

  it("isolates shuffled sessions and gives the same prompt and starting file to each arm", async () => {
    const first = await run("936")
    const second = await run("936")
    expect(first.rows.map((r) => r.condition)).toEqual(
      second.rows.map((r) => r.condition)
    )
    expect(first.summary.passes).toEqual({ none: 6, empty: 6, approved: 6 })
    for (const task of tasks) {
      const rows = first.rows.filter((r) => r.task === task.id)
      expect(new Set(rows.map((r) => r.startHash)).size).toBe(1)
      expect(new Set(rows.map((r) => r.promptHash)).size).toBe(1)
      expect(rows.filter((r) => r.opened).map((r) => r.condition)).toEqual(["approved"])
      expect(rows.find((r) => r.condition === "empty").tools).toEqual(
        rows.find((r) => r.condition === "approved").tools
      )
    }
  })

  it("keeps hidden checks and notes out of the agent input until retrieval", async () => {
    const seen = []
    const result = await run("blind", {
      identity: { name: "blind" },
      async next(input) {
        seen.push(input)
        return { action: "submit", rules: compact(input.file) }
      },
    })
    expect(seen).toHaveLength(18)
    for (const input of seen) {
      expect(Object.keys(input).sort()).toEqual(["file", "history", "prompt", "tools"])
      expect(input.history).toEqual([])
      expect(Object.keys(input.file).sort()).toEqual(["inputs", "rules"])
    }
    expect(result.summary.notSurfaced).toHaveLength(6)
    expect(result.summary.notOpened).toEqual([])
  })

  it("counts only paired gains and regressions, excluding harness errors", () => {
    const rows = ["g", "r", "unavailable"].flatMap((task) => [
      {
        task,
        condition: "none",
        pass: task === "r",
        error: task === "unavailable" ? "timeout" : null,
      },
      { task, condition: "approved", pass: task !== "r" },
    ])
    expect(summarize(rows).comparisons.none).toEqual({
      gains: ["g"],
      regressions: ["r"],
      unscored: ["unavailable"],
    })
  })
})
