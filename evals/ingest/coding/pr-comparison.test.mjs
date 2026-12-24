import { readFileSync } from "node:fs"
import { describe, expect, it, vi } from "vitest"
import { extractNote } from "./collect-pr-notes.mjs"
import { auditComparison, compare, verifySources } from "./pr-comparison.mjs"
import { defaultOpenAIModel } from "./openai.mjs"
import { tasks } from "./tasks.mjs"

const { candidate } = vi.hoisted(() => ({
  candidate: {
    title: "Synthetic note",
    choice: "Keep the warning",
    reason: "filters can hide all matches",
    citations: [{ evidenceId: "pr:42", excerpt: "Keep the warning" }],
  },
}))
vi.mock("node:fs", async (importOriginal) => {
  const fs = await importOriginal()
  const { createHash } = await import("node:crypto")
  return {
    ...fs,
    readFileSync(path, ...args) {
      const raw = fs.readFileSync(path, ...args)
      if (!String(path).endsWith("/pr-sources.json")) return raw
      const pins = JSON.parse(raw)
      const digest = createHash("sha256")
        .update(
          JSON.stringify([
            candidate.title,
            candidate.choice,
            candidate.reason,
            candidate.citations,
          ])
        )
        .digest("hex")
      return JSON.stringify(
        pins.map((pin) => (pin.noteHash ? { ...pin, noteHash: digest } : pin))
      )
    },
  }
})

const sources = JSON.parse(
  readFileSync(new URL("pr-sources.json", import.meta.url), "utf8")
).map((pin) => ({ ...pin, candidate: pin.noteHash ? candidate : null }))
const identity = { provider: "openai", name: defaultOpenAIModel, reasoning: "low" }
function agent() {
  return {
    identity,
    next: vi.fn(async (input) => {
      const task = tasks.find((t) => t.start === input.file)
      return {
        inputTokens: 100,
        outputTokens: 20,
        expression: input.note ? task.reference : "false",
      }
    }),
  }
}

describe("PR and authored memory comparison", () => {
  it("screens, validates and pins the merged public source before extraction", () => {
    const { now, source, title, evidence } = JSON.parse(
      readFileSync("tests/fixtures/ingest/cap.json", "utf8")
    )
    const repo = "makenotion/lore"
    const url = "https://github.com/" + repo + "/pull/" + source.pr
    const snapshot = {
      source: { ...source, repo, url, observedAt: now },
      title,
      evidence: [{ ...evidence[0], url }],
    }
    const pin = { id: "example", commit: source.mergeSha, pr: source.pr }
    const note = extractNote(pin, snapshot)
    expect(note.candidate.citations[0].url).toBe(url)
    expect(() => extractNote({ ...pin, commit: "a".repeat(40) }, snapshot)).toThrow()
    snapshot.evidence[0].text += " /Users/example/private"
    expect(extractNote(pin, snapshot)).toMatchObject({
      candidate: null,
      reason: "sensitive_source",
    })
  })
  it("uses the unaided answer exactly once on abstentions and excludes metadata", async () => {
    const a = agent()
    const report = await compare(sources, a)
    expect(a.next).toHaveBeenCalledTimes(55)
    expect(report.results).toMatchObject({
      requests: 55,
      covered: 7,
      abstentions: 17,
      inputTokens: 5500,
      all: {
        byCondition: {
          authored: { passes: 24 },
          extracted: { passes: 7 },
          none: { passes: 0 },
        },
      },
      outsideDevelopment: { byCondition: { extracted: { tasks: 16, passes: 0 } } },
      withNote: { byCondition: { extracted: { tasks: 7, passes: 7 } } },
    })
    const auto = a.next.mock.calls.filter(
      ([input]) => input.note?.title === candidate.title
    )
    expect(auto).toHaveLength(7)
    for (const [input, canSearch] of auto) {
      expect(canSearch).toBe(false)
      const t = tasks.find((t) => t.start === input.file)
      expect(input).toEqual({
        request: t.prompt,
        file: t.start,
        note: {
          title: candidate.title,
          text: candidate.choice + "\n" + candidate.reason,
        },
      })
    }
    expect(auditComparison(report, sources)).toEqual(report.results)
    const wrong = structuredClone(report)
    wrong.rows[0].inputHash = wrong.rows[1].inputHash
    expect(() => auditComparison(wrong, sources)).toThrow()
    report.rows[0].pass = !report.rows[0].pass
    expect(() => auditComparison(report, sources)).toThrow()
  })
  it("blocks missing sources, edited notes, evidence drift and forged abstentions before dispatch", async () => {
    const a = agent()
    expect(() => verifySources(sources.slice(1))).toThrow()
    for (const change of [
      (r) => (r.candidate.reason = "edited"),
      (r) => (r.candidate.citations[0].excerpt = "edited"),
      (r) => (r.contentHash = "0".repeat(64)),
      (r) => (r.candidate = null),
    ]) {
      const altered = structuredClone(sources)
      change(altered.find((r) => r.candidate))
      await expect(compare(altered, a)).rejects.toThrow()
    }
    expect(a.next).not.toHaveBeenCalled()
  })
  it("stops on a provider failure instead of substituting a control", async () => {
    const a = agent()
    a.next.mockRejectedValueOnce(Error("offline"))
    await expect(compare(sources, a)).rejects.toThrow("agent_error")
    expect(a.next).toHaveBeenCalledOnce()
  })
})
