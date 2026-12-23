import { describe, expect, it, vi } from "vitest"
import { execFileSync } from "node:child_process"
import { budget } from "./agent.mjs"
import { audit } from "./audit.mjs"
import { defaultOpenAIModel as model, openAIAgent } from "./openai.mjs"
import { experiment, session } from "./run.mjs"
import { fixtureSearch } from "./search.mjs"
import { tasks, withExample } from "./tasks.mjs"

const key = "sk-example-not-a-key"
const task = tasks[0]
function reply(text, extras = {}) {
  return Response.json({
    status: "completed",
    model,
    usage: { input_tokens: 128, output_tokens: 27 },
    output: [
      { type: "reasoning", summary: [] },
      { type: "message", role: "assistant", content: [{ type: "output_text", text }] },
    ],
    ...extras,
  })
}
describe("OpenAI coding sessions", () => {
  it("runs the entire four-arm study with isolated requests and a real fixture search", async () => {
    const cases = withExample()
    const request = vi.fn(async (url, options) => {
      const body = JSON.parse(options.body)
      const t = cases.find((t) => body.input.includes(t.start))
      if (body.instructions.includes("SEARCH")) return reply("SEARCH " + t.title)
      return reply(t.reference)
    })
    const agent = openAIAgent(model, request, key)
    const report = await experiment({ tasks: cases, agent, search: fixtureSearch(cases) })
    report.example = true
    expect(request).toHaveBeenCalledTimes(120)
    expect(agent.problem).toBeNull()
    for (const [url, options] of request.mock.calls) {
      expect(url).toBe("https://api.openai.com/v1/responses")
      expect(options.headers.Authorization).toBe("Bearer " + key)
      expect(options.redirect).toBe("error")
      expect(options.signal).toBeInstanceOf(AbortSignal)
      const body = JSON.parse(options.body)
      expect(body).toMatchObject({
        model,
        store: false,
        tools: [],
        stream: false,
        reasoning: { effort: "low" },
      })
      expect(Object.keys(body).sort()).toEqual([
        "input",
        "instructions",
        "max_output_tokens",
        "model",
        "reasoning",
        "store",
        "stream",
        "tools",
      ])
      const t = cases.find((t) => body.input.includes(t.start))
      expect(body.input.startsWith(t.prompt + "\n" + t.start)).toBe(true)
      expect(body.input).not.toContain(t.commit)
      expect(body.input).not.toContain(JSON.stringify(t.tests))
      expect(body.input).not.toContain(key)
    }
    expect(audit(report)).toMatchObject({
      trials: 96,
      errors: 0,
      searches: 24,
      passes: { none: 24, irrelevant: 24, relevant: 24, optional: 24 },
    })
    expect(report.summary.byCondition.optional).toMatchObject({
      inputTokens: 24 * 256,
      outputTokens: 24 * 54,
    })
    const requests = request.mock.calls.map(([, init]) => JSON.parse(init.body))
    expect(
      requests.filter((r) => r.max_output_tokens === budget.outputTokens - 27)
    ).toHaveLength(24)
    expect(JSON.stringify(report)).not.toContain(key)
  })
  it("does not make any calls when a credential or model is invalid", () => {
    const request = vi.fn()
    expect(() => openAIAgent(model, request, "")).toThrow("OPENAI_API_KEY")
    expect(() => openAIAgent("not-a-snapshot", request, key)).toThrow("snapshot")
    expect(request).not.toHaveBeenCalled()
  })
  it.each([401, 429, 503])(
    "stops further traffic after HTTP %s without echoing the body",
    async (status) => {
      const request = vi.fn(async () => new Response(key, { status }))
      const agent = openAIAgent(model, request, key)
      for (let i = 0; i < 2; i++) {
        const row = await session({ task, agent, arm: "none" })
        expect(row.error).toBe("agent_error")
        expect(JSON.stringify(row)).not.toContain(key)
      }
      expect(agent.problem).toContain("HTTP " + status)
      expect(agent.problem).not.toContain(key)
      expect(request).toHaveBeenCalledOnce()
    }
  )
  it("counts truncation as a failed answer and rejects an unexpected snapshot", async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce(reply("true", { status: "incomplete" }))
      .mockResolvedValueOnce(reply("true", { model: "changed" }))
    const agent = openAIAgent(model, request, key)
    expect(await session({ task, agent, arm: "none" })).toMatchObject({
      failure: "incomplete",
      outputTokens: 27,
      pass: false,
      error: null,
    })
    expect(await session({ task, agent, arm: "none" })).toMatchObject({
      error: "agent_error",
    })
    expect(agent.problem).toContain("snapshot")
  })
  it("previews hosted usage without a key or network", () => {
    const stdout = execFileSync(
      process.execPath,
      [
        "node_modules/vite-node/vite-node.mjs",
        "evals/ingest/coding/benchmark.mjs",
        "--example",
        "--openai",
        "--dry-run",
      ],
      { encoding: "utf8", env: { ...process.env, OPENAI_API_KEY: "" } }
    )
    expect(JSON.parse(stdout)).toEqual({
      provider: "openai",
      model,
      example: true,
      trials: 96,
      maxRequests: 120,
      maxOutputTokens: 73728,
    })
  }, 20000)
})
