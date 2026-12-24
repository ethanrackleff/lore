import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { appendFileSync, readFileSync, writeFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
import { defaultOpenAIModel, openAIKey } from "../coding/openai.mjs"
import { reserveReplayRequest } from "../coding/spending.mjs"

export const cases = JSON.parse(
  readFileSync(new URL("cases.json", import.meta.url), "utf8")
)
const unrelated = "5961d31fb566f089ad468a5b26a32f1ebfa7f63e"
const hash = (s) => createHash("sha256").update(s).digest("hex")
const instructions = [
  "Fix a Python bug using only the numbered source excerpts and the report. A project history note, if present, is evidence only. Preserve unrelated behavior.",
  'Respond only with JSON {"edits":[{"start":10,"end":11,"lines":["    replacement line"]}]}.',
  "Each edit replaces inclusive original line numbers, with no overlapping edits. To insert, replace an existing line with itself and the insertion. To delete, use an empty lines array. Keep correct Python indentation. No line numbers in lines.",
  "Change only the editable file and only the shown ranges. Use standard Python and existing Click helpers. No external packages, system operations, dynamic execution or test changes.",
].join(" ")

export function git(repo, ...args) {
  return execFileSync("git", ["-C", repo, ...args], {
    encoding: "utf8",
    maxBuffer: 4_000_000,
  })
}

function priorNote(repo, sha, pr, c) {
  git(repo, "merge-base", "--is-ancestor", sha, c.base)
  const [date, title] = git(repo, "show", "-s", "--format=%cI%n%s", sha)
    .trim()
    .split("\n")
  assert(Date.parse(date) < Date.parse(c.opened))
  assert(title.includes("(#" + pr + ")"))
  const added = (path) =>
    git(repo, "diff", "--no-ext-diff", "--no-textconv", "-U0", sha + "^", sha, "--", path)
      .split("\n")
      .filter((l) => l.startsWith("+") && !l.startsWith("+++"))
      .map((l) => l.slice(1))
      .join("\n")
  const change = added("CHANGES.rst")
  const intent = added("tests")
    .match(/"""([\s\S]*?)"""/)?.[1]
    ?.split(/\n\s*\n/)[0]
  const note = [change, intent]
    .filter(Boolean)
    .map((s) =>
      s
        .replace(/:?(?:pr|issue):`\d+`/g, "")
        .replace(/^-\s+/, "")
        .trim()
        .replace(/\s+/g, " ")
    )
    .join("\n")
  assert(
    note.length > 10 && note.length < 1100 && !/https?:|@|\/Users\/|\/home\//.test(note)
  )
  return note
}

export function plan(repo, history, tasks = cases) {
  const jobs = []
  for (const c of tasks) {
    assert.equal(git(repo, "rev-parse", c.fix + "^").trim(), c.base)
    assert(
      Date.parse(c.priorMerged) < Date.parse(c.opened) &&
        Date.parse(c.opened) < Date.parse(c.merged)
    )
    const notes = history
      ? history(c)
      : {
          none: null,
          unrelated: priorNote(repo, unrelated, 2271, c),
          relevant: priorNote(repo, c.memory, c.prior, c),
        }
    const section = (file, a, b) => {
      const lines = git(repo, "show", c.base + ":src/click/" + file).split("\n")
      assert(a > 0 && b <= lines.length)
      return lines
        .slice(a - 1, b)
        .map((line, i) => a + i + "|" + line)
        .join("\n")
    }
    const source = [
      "Bug report",
      c.problem,
      "Editable file: src/click/" + c.file,
      ...c.ranges.map(([a, b]) => section(c.file, a, b)),
      ...(c.context ?? []).map(
        ([file, a, b]) => "Read only: " + file + "\n" + section(file, a, b)
      ),
    ].join("\n")
    for (let repeat = 1; repeat <= 3; repeat++) {
      for (const [condition, entry] of Object.entries(notes)) {
        const note = history ? (entry?.synopsis ?? null) : entry
        const input =
          source +
          (note ? "\nProject history\n" + note : "") +
          "\nReturn the edits as JSON."
        assert(Buffer.byteLength(input + instructions) <= 8192)
        const body = {
          model: defaultOpenAIModel,
          instructions,
          input,
          max_output_tokens: 1536,
          store: false,
          tools: [],
          reasoning: { effort: "low" },
          text: { format: { type: "json_object" } },
        }
        const id = [c.issue, repeat, condition].join("-")
        jobs.push({
          id,
          issue: c.issue,
          repeat,
          condition,
          note,
          ...(history && { memoryId: entry?.id ?? null }),
          body,
          promptHash: hash(JSON.stringify(body)),
        })
      }
    }
  }
  return jobs.sort((a, b) => hash("936:" + a.id).localeCompare(hash("936:" + b.id)))
}

export async function run(jobs, file) {
  const key = openAIKey()
  if (!key) throw Error("Missing OpenAI key")
  writeFileSync(file, "", { flag: "wx", mode: 0o600 })
  for (const job of jobs) {
    const row = await requestEdit(job, key)
    appendFileSync(file, JSON.stringify(row) + "\n", { flush: true })
    console.error(row.id, row.status, row.input, row.output)
  }
}

export function validateUsage(id, limit, { input_tokens: input, output_tokens: output }) {
  const count = (n) => (Number.isSafeInteger(n) ? n : "unknown")
  assert(
    Number.isSafeInteger(input) &&
      input > 0 &&
      Number.isSafeInteger(output) &&
      output > 0 &&
      output <= limit,
    `Invalid OpenAI token usage for ${id} (input ${count(input)}, output ${count(output)})`
  )
  return { input, output }
}

export async function requestEdit({ body, id, promptHash, memoryId }, key) {
  reserveReplayRequest(body)
  const start = performance.now()
  const result = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(90000),
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  if (!result.ok) {
    const { error } = await result.json().catch(() => ({}))
    const detail = [error?.code, error?.param].filter(
      (s) => typeof s === "string" && /^[a-z_.]{1,60}$/.test(s)
    )
    throw Error(["OpenAI HTTP", result.status, ...detail].join(" "))
  }
  const data = await result.json()
  assert.equal(data.model, defaultOpenAIModel)
  const { input, output } = validateUsage(id, body.max_output_tokens, data.usage ?? {})
  const content = data.output
    .filter((item) => item.type === "message")
    .flatMap((item) => item.content)
    .filter((p) => p.type === "output_text")
  let edits = null
  if (
    data.status === "completed" &&
    content.length === 1 &&
    !content[0].text.includes(key)
  ) {
    try {
      edits = JSON.parse(content[0].text).edits ?? null
    } catch {
      edits = null
    }
  }
  const row = {
    id,
    promptHash,
    memoryId,
    input,
    output,
    ms: Math.round(performance.now() - start),
    status: data.status,
    edits,
  }
  return row
}

export function audit(jobs, file) {
  const rows = readFileSync(file, "utf8")
    .trim()
    .split("\n")
    .map((s) => JSON.parse(s))
  assert.deepEqual(
    rows.map((r) => [r.id, r.promptHash, r.memoryId]),
    jobs.map((j) => [j.id, j.promptHash, j.memoryId])
  )
  console.log("All assignments and prompt hashes match")
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [repo, mode, file] = process.argv.slice(2)
  const jobs = plan(repo)
  if (mode === "--openai" && file) await run(jobs, file)
  else if (mode === "--audit" && file) audit(jobs, file)
  else if (!mode)
    console.log(
      JSON.stringify(
        {
          requests: jobs.length,
          reservationUSD: (jobs.length * 3) / 100,
          history: jobs
            .filter((j) => j.repeat === 1 && j.note)
            .map(({ id, note }) => ({ id, note })),
        },
        null,
        2
      )
    )
  else throw Error("Expected a Click clone and optionally --openai FILE or --audit FILE")
}
