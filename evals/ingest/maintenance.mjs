import { createHash, randomBytes } from "node:crypto"
import { pathToFileURL } from "node:url"
import { parseArgs } from "node:util"
import { tasks, workspace, checkPatch } from "./tasks.mjs"

const conditions = ["none", "empty", "approved"]
const budget = { turns: 4, milliseconds: 90000, tokensPerTurn: 512 }
const digest = (data) => createHash("sha256").update(JSON.stringify(data)).digest("hex")
const instructions = [
  "Edit policy.json by reducing the number of rules without changing behavior.",
  "First matching rule wins. Patterns use 1 for true, 0 for false and * for either, in input order.",
  "Return one JSON action. Use submit with rules as [pattern, output] string pairs.",
  "When available, list returns the project’s approved notes and open retrieves a listed note by id.",
  "Use [] for rules and an empty id where a field is unused.",
].join(" ")

export function compact({ rules }) {
  const result = []
  const remaining = [...rules]
  while (remaining.length) {
    const [pattern, value] = remaining.shift()
    const match = remaining.findIndex(
      ([other, output]) =>
        output === value && [...pattern].filter((c, i) => c !== other[i]).length === 1
    )
    if (match < 0) result.push([pattern, value])
    else {
      const [[other]] = remaining.splice(match, 1)
      result.push([
        [...pattern].map((c, i) => (c === other[i] ? c : "*")).join(""),
        value,
      ])
    }
  }
  return result
}

export const replay = {
  identity: { name: "scripted-smoke", revision: "1" },
  async next({ file, tools, history }) {
    if (tools.includes("list") && !history.length) return { action: "list" }
    const id = history[0]?.result[0]?.id
    if (id && history.length === 1) return { action: "open", id }
    return { action: "submit", rules: compact(file) }
  },
}

export async function localAgent(model, request = fetch) {
  if (
    !/^[a-z0-9][a-z0-9_.-]*(?:\/[a-z0-9_.-]+)?(?::[a-z0-9_.-]+)?$/i.test(model) ||
    /cloud|remote/i.test(model)
  )
    throw Error("Use a local model tag")
  async function api(path, body, signal = AbortSignal.timeout(10000)) {
    const res = await request("http://127.0.0.1:11434/api/" + path, {
      signal,
      redirect: "error",
      method: body ? "POST" : "GET",
      ...(body
        ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
        : {}),
    })
    if (!res.ok || !res.body) throw Error("Local Ollama request failed")
    const chunks = []
    let size = 0
    for await (const chunk of res.body) {
      size += chunk.length
      if (size > 1048576) throw Error("Response too large")
      chunks.push(chunk)
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"))
  }
  if ((await api("status")).cloud?.disabled !== true)
    throw Error("Disable Ollama cloud features on the server")
  const installed = (await api("tags")).models.find(
    (m) => m.name === model || m.name === model + ":latest"
  )
  if (
    !installed ||
    installed.remote_model ||
    installed.remote_host ||
    !/^(?:sha256:)?[a-f0-9]{64}$/.test(installed.digest)
  )
    throw Error("Install a local model with a digest")
  return {
    identity: { name: installed.name, digest: installed.digest },
    async next(input, signal) {
      const data = await api(
        "chat",
        {
          model: installed.name,
          stream: false,
          think: false,
          options: { temperature: 0, seed: 42, num_predict: budget.tokensPerTurn },
          messages: [
            { role: "system", content: instructions },
            { role: "user", content: JSON.stringify(input) },
          ],
          format: {
            type: "object",
            additionalProperties: false,
            required: ["action", "id", "rules"],
            properties: {
              action: { type: "string", enum: input.tools },
              id: { type: "string" },
              rules: {
                type: "array",
                items: {
                  type: "array",
                  items: { type: "string" },
                  minItems: 2,
                  maxItems: 2,
                },
              },
            },
          },
        },
        signal
      )
      if (!data.done || data.done_reason === "length" || data.message?.tool_calls?.length)
        throw Error("Incomplete model response")
      return JSON.parse(data.message.content)
    },
  }
}

async function session(task, condition, agent) {
  const start = performance.now()
  const signal = AbortSignal.timeout(budget.milliseconds)
  const file = workspace(task)
  const note = {
    id: "fixture-" + task.id,
    title: task.prompt.split(".")[0],
    text: task.lesson,
  }
  const tools = condition === "none" ? ["submit"] : ["list", "open", "submit"]
  const history = []
  const row = {
    task: task.id,
    condition,
    startHash: digest(file),
    promptHash: digest([instructions, task.prompt]),
    tools,
    surfaced: null,
    opened: null,
    pass: false,
    error: null,
    costUsd: null,
  }
  try {
    for (let i = 0; i < budget.turns; i++) {
      const response = await agent.next(
        structuredClone({ prompt: task.prompt, file, tools, history }),
        signal
      )
      if (!tools.includes(response.action)) throw Error()
      if (response.action === "submit") {
        Object.assign(row, checkPatch(task, response.rules))
        row.patchHash = digest(response.rules ?? null)
        break
      }
      if (response.action === "list") {
        const result =
          condition === "approved" ? [{ id: note.id, title: note.title }] : []
        row.surfaced = result[0]?.id ?? null
        history.push({ action: "list", result })
      } else {
        if (!row.surfaced || response.id !== row.surfaced) throw Error()
        row.opened = note.id
        history.push({ action: "open", result: note })
      }
    }
    if (!row.patchHash) row.error = "turn_limit"
  } catch {
    row.error = signal.aborted ? "timeout" : "agent_error"
  }
  row.elapsedMs = Math.round(performance.now() - start)
  return row
}

export function summarize(rows) {
  const passes = Object.fromEntries(
    conditions.map((c) => [
      c,
      rows.filter((row) => row.condition === c && row.pass).length,
    ])
  )
  const notes = rows.filter((r) => r.condition === "approved")
  const comparisons = {}
  for (const control of ["none", "empty"]) {
    const gains = [],
      regressions = [],
      unscored = []
    for (const run of notes) {
      const other = rows.find((r) => r.condition === control && r.task === run.task)
      if (!other || run.error || other.error) unscored.push(run.task)
      else if (other.pass !== run.pass) (run.pass ? gains : regressions).push(run.task)
    }
    comparisons[control] = { gains, regressions, unscored }
  }
  return {
    passes,
    comparisons,
    notSurfaced: notes.filter((r) => !r.surfaced).map((r) => r.task),
    notOpened: notes.filter((r) => r.surfaced && !r.opened).map((r) => r.task),
  }
}

export async function run(seed, agent = replay) {
  const rows = []
  for (const task of tasks) {
    const order = conditions
      .map((c) => ({ c, rank: digest([seed, task.id, c]) }))
      .sort((a, b) => a.rank.localeCompare(b.rank))
    for (const { c } of order) rows.push(await session(task, c, agent))
  }
  const cap = tasks[0]
  return {
    version: 1,
    mode: "fixture_replay",
    agent: agent.identity,
    seed,
    budget,
    visibleFiles: ["policy.json"],
    autosave: false,
    demo: {
      source: cap.evidence,
      proposal: cap.lesson,
      review: "simulated approval",
      runs: rows.filter((r) => r.task === cap.id),
    },
    summary: summarize(rows),
    rows,
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const {
    values: { model, seed = randomBytes(8).toString("hex") },
  } = parseArgs({ options: { model: { type: "string" }, seed: { type: "string" } } })
  const result = await run(seed, model === undefined ? replay : await localAgent(model))
  console.log(JSON.stringify(result, null, 2))
  if (result.rows.some((row) => row.error || (model === undefined && !row.pass)))
    process.exitCode = 1
}
