import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
import { budget, protocol } from "./agent.mjs"
import { check } from "./check.mjs"
import { isOpenAIModel } from "./openai.mjs"
import { tasks } from "./tasks.mjs"

const arms = ["none", "irrelevant", "relevant", "optional"]
const pairs = [
  ["relevant", "none"],
  ["relevant", "irrelevant"],
  ["optional", "none"],
  ["optional", "relevant"],
  ["irrelevant", "none"],
]
const hash = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex")

export function replay(row, task, arm, minOutput) {
  const require = (ok, field) => assert(ok, `${task.id} (${arm}) has invalid ${field}`)
  require(row.task === task.id && row.condition === arm, "task or arm order")
  require(row.startHash ===
    hash({ request: task.prompt, file: task.start }), "start hash")
  const injected =
    arm === "relevant" ? task.id : arm === "irrelevant" ? task.distractor : null
  require(row.injected === injected, "note assignment")
  require(Number.isSafeInteger(row.elapsedMs) && row.elapsedMs >= 0, "elapsed time")
  const searched = row.query !== null
  if (searched) {
    require(arm === "optional" &&
      typeof row.query === "string" &&
      row.query.trim() &&
      row.query.length <= 240 &&
      !row.query.includes("\n"), "query")
  }
  require(row.returned === null ||
    (searched && tasks.some((t) => t.id === row.returned)), "search result")
  const offline = row.error === "timeout" || row.error === "agent_error"
  const searchError = row.error === "search_error"
  require(row.error === null ||
    offline ||
    (searchError && searched && row.returned === null), "error kind")
  const exhausted =
    searched &&
    row.turns === 1 &&
    row.failure === "incomplete" &&
    budget.outputTokens - row.outputTokens < minOutput
  const turns = offline
    ? Number(searched)
    : searched && !searchError && !exhausted
      ? 2
      : 1
  require(row.turns === turns, "turn count")
  for (const count of [row.inputTokens, row.outputTokens]) {
    require(offline
      ? count === null
      : Number.isSafeInteger(count) && count >= turns, "token count")
  }
  require(offline || row.outputTokens <= budget.outputTokens, "generation budget")
  if (Object.hasOwn(row, "expression")) {
    require(!row.error &&
      !exhausted &&
      typeof row.expression === "string" &&
      row.expression.trim() &&
      !row.expression.includes("\n"), "submission")
    const result = check(task, row.expression)
    for (const key of Object.keys(result))
      assert.deepEqual(
        row[key],
        result[key],
        `${task.id} (${arm}) disagrees with replay on ${key}`
      )
  } else {
    require(row.pass === false &&
      !("failed" in row) &&
      !("regressions" in row), "missing submission score")
    require(row.error
      ? !("failure" in row)
      : ["incomplete", "invalid_response", "invalid_action"].includes(
          row.failure
        ), "missing submission cause")
  }
}

function totals(rows) {
  const sum = (key) =>
    rows.some((r) => r[key] === null) ? null : rows.reduce((n, r) => n + r[key], 0)
  return {
    tasks: rows.length,
    passes: rows.filter((r) => r.pass).length,
    errors: rows.filter((r) => r.error).length,
    noSubmission: rows.filter((r) => !r.expression && !r.error).length,
    regressedTasks: rows.filter((r) => r.regressions?.length).length,
    regressedChecks: rows.flatMap((r) => r.regressions ?? []).length,
    elapsedMs: sum("elapsedMs"),
    inputTokens: sum("inputTokens"),
    outputTokens: sum("outputTokens"),
  }
}

function compare(actual, grouped, treatment, control) {
  const expected = { treatment, control, gains: [], losses: [], unscored: [] }
  for (const [i, a] of grouped[treatment].entries()) {
    const b = grouped[control][i]
    if (a.error || b.error) expected.unscored.push(a.task)
    else if (a.pass !== b.pass) expected[a.pass ? "gains" : "losses"].push(a.task)
  }
  const { exactTwoSidedP, ...rest } = actual
  assert.deepEqual(rest, expected, `Incorrect pairing for ${treatment} vs ${control}`)
  const { gains, losses, unscored } = expected
  if (unscored.length === tasks.length) return assert.equal(exactTwoSidedP, null)
  let distribution = [1]
  for (let n = 0; n < gains.length + losses.length; n++) {
    distribution = Array.from(
      { length: n + 2 },
      (_, i) => ((distribution[i - 1] ?? 0) + (distribution[i] ?? 0)) / 2
    )
  }
  const tail = distribution
    .slice(0, 1 + Math.min(gains.length, losses.length))
    .reduce((sum, p) => sum + p, 0)
  assert(
    Number.isFinite(exactTwoSidedP) &&
      Math.abs(exactTwoSidedP - Math.min(1, 2 * tail)) < 1e-12,
    "Incorrect paired probability"
  )
}

function reproduce(task) {
  const starter = task.start.split("return ")[1].slice(0, -3)
  const [args, expected] = task.tests.find(
    (test) => !check({ ...task, tests: [test] }, starter).pass
  )
  const example = `With positional arguments ${JSON.stringify(args)}, the function should return ${JSON.stringify(expected)}.`
  return { ...task, prompt: [task.prompt, example].join("\n") }
}

export function audit(report) {
  assert(
    report.version === 1 && report.kind === "historical-expressions",
    "Expected one historical coding run"
  )
  const { name, digest, provider } = report.model ?? {}
  assert(typeof name === "string" && name.trim(), "Invalid model identity")
  if (provider === "openai") {
    assert(isOpenAIModel(name), "Unrecognized OpenAI model")
    assert.deepEqual(
      report.model,
      { provider, name, reasoning: "low" },
      "Invalid OpenAI identity"
    )
    const { milliseconds, outputTokens } = budget
    assert.deepEqual(report.budget, { milliseconds, outputTokens }, "Budget mismatch")
  } else {
    assert.deepEqual(report.model, { name, digest }, "Invalid local identity")
    assert(
      typeof digest === "string" && /^(?:sha256:)?[0-9a-f]{64}$/.test(digest),
      "Invalid model digest"
    )
    assert.deepEqual(report.budget, budget, "Budget mismatch")
  }
  assert(
    !Object.hasOwn(report, "example") || report.example === true,
    "Invalid example flag"
  )
  const cases = report.example ? tasks.map(reproduce) : tasks
  assert.equal(report.tasksHash, hash(cases), "Task hash mismatch")
  assert.equal(report.promptHash, hash(protocol(false)), "Prompt hash mismatch")
  assert.equal(
    report.optionalPromptHash,
    hash(protocol(true)),
    "Search prompt hash mismatch"
  )
  const { rows, orderSeed, summary } = report
  assert(
    typeof orderSeed === "string" &&
      Array.isArray(rows) &&
      rows.length === tasks.length * arms.length,
    "Expected every task and arm exactly once"
  )
  const grouped = Object.fromEntries(arms.map((arm) => [arm, []]))
  let index = 0
  for (const task of cases) {
    const order = arms.map((arm) => [hash([orderSeed, task.id, arm]), arm]).sort()
    for (const [, arm] of order) {
      const row = rows[index++]
      replay(row, task, arm, provider === "openai" ? 16 : 1)
      grouped[arm].push(row)
    }
  }
  const byCondition = Object.fromEntries(arms.map((arm) => [arm, totals(grouped[arm])]))
  const searches = rows.filter((r) => r.query !== null).length
  const relevantReturned = rows.filter((r) => r.returned === r.task).length
  const { comparisons, ...counts } = summary
  assert.deepEqual(
    counts,
    { byCondition, searches, relevantReturned },
    "Summary counts mismatch"
  )
  assert.equal(comparisons.length, pairs.length, "Missing comparison")
  pairs.forEach(([a, b], i) => compare(comparisons[i], grouped, a, b))
  const { gains, losses, unscored, exactTwoSidedP } = comparisons[1]
  return {
    tasks: tasks.length,
    trials: rows.length,
    submissions: rows.filter((r) => r.expression).length,
    passes: Object.fromEntries(arms.map((arm) => [arm, byCondition[arm].passes])),
    errors: rows.filter((r) => r.error).length,
    searches,
    relevantReturned,
    primary: {
      gains: gains.length,
      losses: losses.length,
      unscored: unscored.length,
      exactTwoSidedP,
    },
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  assert(process.argv.length === 3, "Usage: node audit.mjs <report.json>")
  console.log(JSON.stringify(audit(JSON.parse(readFileSync(process.argv[2], "utf8")))))
}
