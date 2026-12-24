import { createHash } from "node:crypto"
import { budget, protocol } from "./agent.mjs"
import { check } from "./check.mjs"

export const conditions = ["none", "irrelevant", "relevant", "optional"]
const hash = (item) => createHash("sha256").update(JSON.stringify(item)).digest("hex")
const note = ({ title, memory }) => ({ title, text: memory })

export function validate(tasks) {
  if (!tasks.length || new Set(tasks.map((t) => t.id)).size !== tasks.length)
    throw Error("Invalid task set")
  for (const task of tasks) {
    const starter = task.start.match(/\breturn (.*); \}$/)?.[1]
    const before = check(task, starter)
    if (
      !check(task, task.reference).pass ||
      before.failure !== "wrong_result" ||
      before.failed.length === task.tests.length
    )
      throw Error("Invalid controls for " + task.id)
  }
}

export async function session({ task, arm, agent, distractor, search }) {
  const start = performance.now()
  const signal = AbortSignal.timeout(budget.milliseconds)
  const input = { request: task.prompt, file: task.start }
  const row = {
    task: task.id,
    condition: arm,
    startHash: hash(input),
    injected: null,
    query: null,
    returned: null,
    inputTokens: 0,
    outputTokens: 0,
    turns: 0,
    pass: false,
    error: null,
  }
  const injected = arm === "relevant" ? task : arm === "irrelevant" ? distractor : null
  if (injected) {
    input.note = note(injected)
    row.injected = injected.id
  }
  try {
    for (let turn = 0; turn < 2; turn++) {
      const canSearch = arm === "optional" && turn === 0
      const remaining = budget.outputTokens - row.outputTokens
      if (remaining < (agent.identity?.provider === "openai" ? 16 : 1)) {
        row.failure = "incomplete"
        break
      }
      const action = await agent.next(
        structuredClone(input),
        canSearch,
        signal,
        remaining
      )
      row.turns++
      row.inputTokens += action.inputTokens
      row.outputTokens += action.outputTokens
      if (row.outputTokens > budget.outputTokens) {
        row.failure = "incomplete"
        break
      }
      if (action.error) {
        row.failure = action.error
        break
      }
      if (action.query && canSearch && !action.expression) {
        row.query = action.query
        let hit
        try {
          hit = await search(action.query)
        } catch {
          row.error = "search_error"
          break
        }
        row.returned = hit?.id ?? null
        input.search = { query: action.query, result: hit ? note(hit) : null }
        continue
      }
      if (action.query || !action.expression) {
        row.failure = "invalid_action"
        break
      }
      row.expression = action.expression
      Object.assign(row, check(task, action.expression))
      break
    }
  } catch {
    row.error = signal.aborted ? "timeout" : "agent_error"
    row.inputTokens = null
    row.outputTokens = null
  }
  row.elapsedMs = Math.round(performance.now() - start)
  return row
}

function paired(rows, treatment, control) {
  const gains = [],
    losses = [],
    unscored = []
  const treated = rows.filter((r) => r.condition === treatment)
  for (const row of treated) {
    const other = rows.find((r) => r.condition === control && r.task === row.task)
    if (!other || other.error || row.error) unscored.push(row.task)
    else if (row.pass !== other.pass) (row.pass ? gains : losses).push(row.task)
  }
  const n = gains.length + losses.length
  let sum = 1,
    coefficient = 1
  for (let i = 1; i <= Math.min(gains.length, losses.length); i++) {
    coefficient *= (n - i + 1) / i
    sum += coefficient
  }
  return {
    treatment,
    control,
    gains,
    losses,
    unscored,
    exactTwoSidedP:
      treated.length > unscored.length ? Math.min(1, (2 * sum) / 2 ** n) : null,
  }
}

const standardPairs = [
  ["relevant", "none"],
  ["relevant", "irrelevant"],
  ["optional", "none"],
  ["optional", "relevant"],
  ["irrelevant", "none"],
]

export function summarize(rows, arms = conditions, pairs = standardPairs) {
  const byCondition = {}
  for (const arm of arms) {
    const selected = rows.filter((r) => r.condition === arm)
    if (!selected.length) continue
    const total = (key) =>
      selected.some((r) => r[key] == null)
        ? null
        : selected.reduce((s, r) => s + r[key], 0)
    byCondition[arm] = {
      tasks: selected.length,
      passes: selected.filter((r) => r.pass).length,
      errors: selected.filter((r) => r.error).length,
      noSubmission: selected.filter((r) => !r.expression && !r.error).length,
      regressedTasks: selected.filter((r) => r.regressions?.length).length,
      regressedChecks: selected.reduce((s, r) => s + (r.regressions?.length ?? 0), 0),
      elapsedMs: total("elapsedMs"),
      inputTokens: total("inputTokens"),
      outputTokens: total("outputTokens"),
    }
  }
  return {
    byCondition,
    comparisons: pairs
      .filter(([a, b]) => byCondition[a] && byCondition[b])
      .map(([a, b]) => paired(rows, a, b)),
    searches: rows.filter((r) => r.query).length,
    relevantReturned: rows.filter((r) => r.returned === r.task).length,
  }
}

export async function experiment({
  tasks,
  agent,
  seed = "936",
  pilot = false,
  search,
  onRow = () => {},
}) {
  validate(tasks)
  const rows = []
  for (const task of tasks) {
    const rank = (arm) => hash([seed, task.id, arm])
    const order = pilot
      ? ["none"]
      : [...conditions].sort((a, b) => rank(a).localeCompare(rank(b)))
    const distractor = pilot ? null : tasks.find((t) => t.id === task.distractor)
    if (!pilot && (!distractor || distractor === task || !search))
      throw Error("Missing control")
    for (const arm of order) {
      const row = await session({ task, arm, agent, distractor, search })
      rows.push(row)
      onRow(row)
    }
  }
  return {
    version: 1,
    kind: pilot ? "pilot" : "historical-expressions",
    model: agent.identity,
    budget:
      agent.identity?.provider === "openai"
        ? { milliseconds: budget.milliseconds, outputTokens: budget.outputTokens }
        : budget,
    orderSeed: seed,
    tasksHash: hash(tasks),
    promptHash: hash(protocol(false)),
    optionalPromptHash: hash(protocol(true)),
    summary: summarize(rows),
    rows,
  }
}
