import assert from "node:assert/strict"
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs"
import { openAIKey } from "../coding/openai.mjs"
import { requestEdit } from "./click.mjs"

export function groups(jobs) {
  const grouped = new Map()
  for (const job of jobs) {
    const key = [job.issue, job.repeat, job.promptHash].join(":")
    if (!grouped.has(key)) grouped.set(key, [])
    grouped.get(key).push(job)
  }
  return [...grouped.values()]
}

const readRows = (file) =>
  readFileSync(file, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((s) => JSON.parse(s))

function assignments(jobs, rows) {
  const byId = new Map(rows.map((r) => [r.id, r]))
  assert.equal(byId.size, rows.length, "Duplicate responses")
  const expanded = new Map()
  for (const [first, ...rest] of groups(jobs)) {
    const row = byId.get(first.id)
    assert(
      row && row.promptHash === first.promptHash && row.memoryId === first.memoryId,
      "Missing or changed response"
    )
    expanded.set(first.id, row)
    for (const job of rest) {
      expanded.set(job.id, {
        ...row,
        id: job.id,
        memoryId: job.memoryId,
        reusedFrom: first.id,
      })
    }
  }
  return jobs.map((job) => expanded.get(job.id))
}

export function auditPaired(jobs, file, log = console.log) {
  const rows = readRows(file)
  assert.deepEqual(
    assignments(
      jobs,
      rows.filter((r) => !r.reusedFrom)
    ),
    rows
  )
  log("Verified paired assignments, prompt hashes, page IDs and shared answers")
}

export async function runPaired(jobs, file, resume = false, generate) {
  assert(!existsSync(file), "Choose a new answer path")
  const partial = file + ".partial"
  const requests = groups(jobs).map(([first]) => first)
  const key = generate ? null : openAIKey()
  if (!generate && !key) throw Error("Missing OpenAI key")
  if (!resume) writeFileSync(partial, "", { flag: "wx", mode: 0o600 })
  const rows = readRows(partial)
  const ids = new Set(rows.map((r) => r.id))
  assert.equal(rows.length, ids.size)
  for (const row of rows) {
    const expected = requests.find((j) => j.id === row.id)
    assert(
      expected &&
        row.promptHash === expected.promptHash &&
        row.memoryId === expected.memoryId &&
        !row.reusedFrom,
      "Checkpoint differs from plan"
    )
  }
  const pending = requests.filter((j) => !ids.has(j.id))
  let failure
  async function worker() {
    while (!failure && pending.length) {
      const job = pending.shift()
      try {
        const row = await (generate ?? requestEdit)(job, key)
        appendFileSync(partial, JSON.stringify(row) + "\n", { flush: true })
        rows.push(row)
        if (rows.length % 10 === 0 || rows.length === requests.length)
          console.error(rows.length, "of", requests.length, "requests saved")
      } catch (error) {
        failure = error
      }
    }
  }
  await Promise.all(Array.from({ length: 5 }, worker))
  if (failure) throw failure
  const all = assignments(jobs, rows)
  writeFileSync(file, all.map((r) => JSON.stringify(r) + "\n").join(""), {
    flag: "wx",
    mode: 0o600,
  })
  auditPaired(jobs, file)
}
