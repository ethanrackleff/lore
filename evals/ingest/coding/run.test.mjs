import { describe, expect, it, vi } from "vitest"
import { tasks, withExample } from "./tasks.mjs"
import { check } from "./check.mjs"
import { budget, codingAgent } from "./agent.mjs"
import { experiment, session, summarize, validate } from "./run.mjs"
import { fixtureSearch } from "./search.mjs"

const task = tasks[0]
const tokens = { inputTokens: 25, outputTokens: 8 }
const submit = { expression: task.reference, ...tokens }

describe("historical coding benchmark", () => {
  it("shows only the first failing example to all arms and scores every test", async () => {
    const baseline = structuredClone(tasks)
    const examples = withExample()
    const requests = []
    const agent = {
      async next({ request, file }) {
        requests.push(request)
        return { ...tokens, expression: file.match(/\breturn (.*); \}$/)[1] }
      },
    }
    const { rows } = await experiment({ tasks: examples, agent, search: vi.fn() })
    expect(tasks).toEqual(baseline)
    for (const [i, original] of baseline.entries()) {
      const starter = original.start.match(/\breturn (.*); \}$/)[1]
      const { failed } = check(original, starter)
      const [args, expected] = original.tests[failed[0]]
      const prompt = `${original.prompt}\nWith positional arguments ${JSON.stringify(args)}, the function should return ${JSON.stringify(expected)}.`
      expect(examples[i]).toEqual({ ...original, prompt })
      expect(requests.slice(i * 4, i * 4 + 4)).toEqual(Array(4).fill(prompt))
      for (const row of rows.slice(i * 4, i * 4 + 4))
        expect(row).toMatchObject({ task: original.id, pass: false, failed })
    }
  })

  it("freezes distinct tasks, working reference fixes and unrelated controls", () => {
    expect(tasks).toHaveLength(24)
    expect(new Set(tasks.map((t) => t.commit)).size).toBe(tasks.length)
    expect(tasks.every((t) => /^[a-f0-9]{40}$/.test(t.commit))).toBe(true)
    validate(tasks)
    for (const t of tasks) {
      const other = tasks.find((o) => o.id === t.distractor)
      expect(other.id).not.toBe(t.id)
      expect(other.distractor).toBe(t.id)
      expect(Math.abs(other.memory.length - t.memory.length)).toBeLessThan(50)
    }
    expect(() => validate([{ ...task, reference: "false" }])).toThrow()
  })
  it("hides checks, injects the assigned note and resets each session", async () => {
    const seen = []
    const agent = {
      identity: { name: "test" },
      async next(input, canSearch) {
        seen.push({ input, canSearch })
        const t = tasks.find((t) => t.start === input.file)
        return { ...tokens, expression: t.reference }
      },
    }
    const search = vi.fn()
    const result = await experiment({ agent, tasks, search })
    expect(result.rows).toHaveLength(96)
    expect(result.rows.every((r) => r.pass)).toBe(true)
    expect(search).not.toHaveBeenCalled()
    for (const [i, row] of result.rows.entries()) {
      const { input, canSearch } = seen[i]
      const t = tasks.find((t) => t.id === row.task)
      const noteId =
        row.condition === "relevant"
          ? t.id
          : row.condition === "irrelevant"
            ? t.distractor
            : null
      const answer = tasks.find((t) => t.id === noteId)
      expect(input).toEqual({
        request: t.prompt,
        file: t.start,
        ...(answer ? { note: { title: answer.title, text: answer.memory } } : {}),
      })
      expect(canSearch).toBe(row.condition === "optional")
      expect(row.injected).toBe(noteId)
    }
    for (const t of tasks)
      expect(
        new Set(result.rows.filter((r) => r.task === t.id).map((r) => r.startHash)).size
      ).toBe(1)
  })
  it("uses Lore keyword retrieval only when the model asks and charges both turns", async () => {
    const search = fixtureSearch(tasks)
    expect(await search("zzzznomatch")).toBeUndefined()
    const next = vi
      .fn()
      .mockResolvedValueOnce({ ...tokens, query: "capped search diagnostics" })
      .mockResolvedValueOnce(submit)
    const row = await session({ task, agent: { next }, arm: "optional", search })
    expect(row).toMatchObject({
      pass: true,
      turns: 2,
      inputTokens: 50,
      outputTokens: 16,
      returned: task.id,
    })
    expect(next.mock.calls[0][0]).not.toHaveProperty("note")
    expect(next.mock.calls[1][0].search.result.text).toBe(task.memory)
    expect(next.mock.calls[1][1]).toBe(false)
    expect(next.mock.calls[1][3]).toBe(budget.outputTokens - 8)
  })
  it("separates model failures from harness errors and counts paired losses", async () => {
    const broken = await session({
      task,
      arm: "optional",
      agent: { next: async () => ({ ...tokens, query: "search" }) },
      search: async () => {
        throw Error()
      },
    })
    expect(broken).toMatchObject({ ...tokens, error: "search_error" })
    const invalid = await session({
      task,
      arm: "relevant",
      agent: { next: async () => ({ ...tokens, error: "invalid_action" }) },
    })
    const control = { task: task.id, condition: "none", pass: true, ...tokens }
    const summary = summarize([control, invalid, broken])
    expect(summary.comparisons[0]).toMatchObject({
      losses: [task.id],
      gains: [],
      unscored: [],
    })
    expect(summary.comparisons[1].unscored).toEqual([task.id])
    expect(summary.byCondition.relevant.noSubmission).toBe(1)
    const rows = Array.from({ length: 6 }, (_, i) => [
      { ...control, task: i, pass: false },
      { ...invalid, task: i, pass: true },
    ]).flat()
    expect(summarize(rows).comparisons[0].exactTwoSidedP).toBe(0.03125)
  })
  it("records provider usage without trusting malformed replies", async () => {
    const mock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ cloud: { disabled: true } }))
      .mockResolvedValueOnce(
        Response.json({ models: [{ name: "gpt-oss:latest", digest: "1".repeat(64) }] })
      )
      .mockResolvedValueOnce(
        Response.json({
          done: true,
          prompt_eval_count: 12,
          eval_count: 13,
          message: {
            content: "SEARCH a note\ntrue",
          },
        })
      )
    const agent = await codingAgent("gpt-oss", mock)
    const row = await session({ task, arm: "optional", agent, search: vi.fn() })
    expect(row).toMatchObject({
      pass: false,
      inputTokens: 12,
      outputTokens: 13,
      failure: "invalid_action",
    })
    expect(JSON.parse(mock.mock.calls[2][1].body)).toMatchObject({
      truncate: false,
      stream: false,
      think: "low",
      options: { temperature: 0, num_predict: budget.outputTokens },
    })
    expect(check(task, task.reference).pass).toBe(true)
  })
})
