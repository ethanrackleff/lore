import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
import { parseArgs } from "node:util"
import { budget, prompt, protocol } from "./agent.mjs"
import { replay } from "./audit.mjs"
import { openAIAgent, defaultOpenAIModel } from "./openai.mjs"
import { session, summarize, validate } from "./run.mjs"
import { tasks } from "./tasks.mjs"

const read = (path) => JSON.parse(readFileSync(path, "utf8"))
const pins = read(new URL("pr-sources.json", import.meta.url))
const development = new Set(
  read(new URL("../manifest.json", import.meta.url)).cases.map((c) => c.mergeSha)
)
const hash = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex")
const model = { provider: "openai", name: defaultOpenAIModel, reasoning: "low" }
const variants = ["none", "authored", "extracted"]
const pairs = [
  ["extracted", "authored"],
  ["extracted", "none"],
  ["authored", "none"],
]
const seed = "936"
const definition = {
  kind: "pr-comparison-v1",
  extractor: "rules-v2",
  model,
  seed,
  tasksHash: hash(tasks),
  sourcesHash: hash(pins),
  protocolHash: hash(protocol(false)),
  outputTokens: budget.outputTokens,
  milliseconds: budget.milliseconds,
}

export function verifySources(sources) {
  assert.equal(sources.length, tasks.length)
  assert.equal(pins.length, tasks.length)
  assert.equal(new Set(pins.map((p) => p.pr)).size, tasks.length)
  return sources.map(({ id, pr, commit, contentHash, reason, candidate }, i) => {
    assert.equal(tasks[i].id, id)
    assert.equal(tasks[i].commit, commit)
    assert.equal(candidate === null, reason !== null)
    const noteHash =
      candidate === null
        ? null
        : hash([candidate.title, candidate.choice, candidate.reason, candidate.citations])
    assert.deepEqual(
      { id, pr, commit, contentHash, reason, noteHash },
      pins[i],
      "Source or extraction changed for " + id
    )
    if (!candidate) return null
    const { title, choice, reason: why } = candidate
    return { title, memory: choice + "\n" + why }
  })
}

function plan(sources) {
  validate(tasks)
  const notes = verifySources(sources)
  return tasks.flatMap((task, i) => {
    const rank = (v) => hash([seed, task.id, v])
    return variants
      .filter((v) => v !== "extracted" || notes[i])
      .sort((a, b) => rank(a).localeCompare(rank(b)))
      .map((variant) => {
        const current = variant === "extracted" ? { ...task, ...notes[i] } : task
        const arm = variant === "none" ? "none" : "relevant"
        const input = { request: task.prompt, file: task.start }
        if (arm === "relevant")
          input.note = { title: current.title, text: current.memory }
        return { variant, task: current, arm, inputHash: hash(prompt(input)) }
      })
  })
}

export function auditComparison(report, sources) {
  assert.deepEqual(report.definition, definition)
  const requests = plan(sources)
  assert.equal(report.rows.length, requests.length)
  const rows = report.rows.map((row, i) => {
    const { variant, task, arm, inputHash } = requests[i]
    assert.equal(row.variant, variant)
    assert.equal(row.inputHash, inputHash)
    assert.equal(row.error, null)
    replay(row, task, arm, 16)
    return { ...row, condition: variant }
  })
  const covered = new Set(pins.filter((p) => p.noteHash).map((p) => p.id))
  const outside = new Set(
    pins.filter((p) => p.pr !== 936 && !development.has(p.commit)).map((p) => p.id)
  )
  const fallbacks = rows.filter((r) => r.condition === "none" && !covered.has(r.task))
  const policy = [...rows, ...fallbacks.map((r) => ({ ...r, condition: "extracted" }))]
  const summary = (subset) => summarize(subset, variants, pairs)
  const total = (key) => rows.reduce((n, r) => n + r[key], 0)
  const results = {
    requests: rows.length,
    covered: covered.size,
    abstentions: fallbacks.length,
    inputTokens: total("inputTokens"),
    outputTokens: total("outputTokens"),
    all: summary(policy),
    withNote: summary(policy.filter((r) => covered.has(r.task))),
    outsideDevelopment: summary(policy.filter((r) => outside.has(r.task))),
  }
  if (Object.hasOwn(report, "results")) assert.deepEqual(report.results, results)
  return results
}

export async function compare(sources, agent, progress = () => {}) {
  assert.deepEqual(agent.identity, model)
  const rows = []
  for (const { variant, task, arm, inputHash } of plan(sources)) {
    const row = await session({ task, arm, agent })
    if (row.error) throw Error(agent.problem ?? row.error)
    rows.push({ ...row, variant, inputHash })
    progress(task.id, variant, row.failure ?? "pass")
  }
  const report = { definition, rows }
  report.results = auditComparison(report, sources)
  return report
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { values } = parseArgs({
    options: {
      candidates: { type: "string" },
      audit: { type: "string" },
      openai: { type: "boolean" },
    },
  })
  if (!values.candidates || (values.audit && values.openai))
    throw Error("Use --candidates FILE with at most one of --audit REPORT or --openai")
  const sources = read(values.candidates)
  const requests = plan(sources).length
  const result = values.audit
    ? auditComparison(read(values.audit), sources)
    : values.openai
      ? await compare(sources, openAIAgent(), console.error)
      : { definition, requests, maxReservationUSD: requests / 100 }
  console.log(JSON.stringify(result, null, 2))
}
