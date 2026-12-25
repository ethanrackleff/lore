import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import {
  appendFileSync,
  closeSync,
  existsSync,
  openSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs"
import { pathToFileURL, fileURLToPath } from "node:url"
import { openAIKey } from "../coding/openai.mjs"

const root = fileURLToPath(new URL("../../results/review/", import.meta.url))
const model = "gpt-5.4-2026-03-05"
const limit = 25_000_000
const hash = (s) => createHash("sha256").update(s).digest("hex")
const append = (f, row) =>
  appendFileSync(f, JSON.stringify(row) + "\n", { mode: 0o600, flush: true })
const read = (f) =>
  existsSync(f)
    ? readFileSync(f, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((s) => JSON.parse(s))
    : []
export function cost(input, output) {
  assert([input, output].every((n) => Number.isSafeInteger(n) && n > 0))
  return Math.ceil(input * 2.5 + output * 15)
}
export function allowance(body) {
  assert.equal(body.model, model)
  assert(
    body.store === false && body.tools.length === 0 && body.max_output_tokens <= 2600
  )
  const bytes = Buffer.byteLength(JSON.stringify(body))
  assert(bytes <= 32000)
  return Math.ceil(1.2 * cost(bytes + 1024, body.max_output_tokens))
}
export function balance(events) {
  const open = new Map()
  let charged = 0
  for (const e of events) {
    if (e.reserve) {
      assert(Number.isSafeInteger(e.reserve) && e.reserve > 0 && !open.has(e.seq))
      open.set(e.seq, e.reserve)
    } else {
      assert(e.usdMicros === cost(e.input, e.output) && e.usdMicros <= open.get(e.seq))
      charged += e.usdMicros
      open.delete(e.seq)
    }
  }
  const held = [...open.values()].reduce((a, b) => a + b, 0)
  return { charged, held, pending: open.size, remaining: limit - charged - held }
}
export async function run(name, digest) {
  assert(
    /^(?:(pilot|extension)-(check|review|variant-[123])|chronology|prevention|gaps|pull-requests)$/.test(
      name
    )
  )
  const followup = ["chronology", "prevention", "gaps", "pull-requests"].includes(name)
  const file = followup ? root + "../" + name + "/" + name : root + name
  const bytes = readFileSync(file + ".json")
  assert.equal(hash(bytes), digest)
  const jobs = JSON.parse(bytes)
  assert(
    jobs.every((j) =>
      followup
        ? j.id.startsWith(name + "/")
        : !/^(chronology|prevention|gaps|pull-requests)\//.test(j.id)
    )
  )
  const key = openAIKey()
  assert(key && key.trim() === key)
  const journal = root + "usage.jsonl"
  const part = file + ".partial"
  const dest = file + "-answers.json"
  const lock = journal + ".lock"
  const fd = openSync(lock, "wx", 0o600)
  try {
    const rows = read(part)
    const expected = new Map(jobs.map(({ id, body }) => [id, hash(JSON.stringify(body))]))
    assert.equal(expected.size, jobs.length)
    const done = new Set()
    for (const r of rows) {
      assert(expected.has(r.id) && expected.get(r.id) === r.promptHash && !done.has(r.id))
      done.add(r.id)
    }
    assert(!existsSync(dest))
    const pending = jobs.filter((j) => !done.has(j.id))
    const events = read(journal)
    const record = (e) => {
      append(journal, e)
      events.push(e)
    }
    let failure
    async function worker() {
      while (pending.length && !failure) {
        try {
          const { id, body } = pending.shift()
          const reserve = allowance(body)
          assert(balance(events).remaining >= reserve, "Review budget exhausted")
          const seq = events.length + 1
          const promptHash = expected.get(id)
          record({ seq, id, promptHash, reserve })
          const start = performance.now()
          const resp = await fetch("https://api.openai.com/v1/responses", {
            method: "POST",
            headers: {
              Authorization: "Bearer " + key,
              "Content-Type": "application/json",
            },
            redirect: "error",
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(120000),
          })
          if (!resp.ok) throw Error("OpenAI HTTP " + resp.status)
          const data = await resp.json()
          assert.equal(data.model, model)
          const { input_tokens: input, output_tokens: output } = data.usage ?? {}
          const usdMicros = cost(input, output)
          assert(usdMicros <= reserve && output <= body.max_output_tokens)
          const text = data.output
            .filter((v) => v.type === "message")
            .flatMap((m) => m.content)
            .filter((v) => v.type === "output_text")
            .map((v) => v.text)
            .join("")
          let answer = null
          if (data.status === "completed" && !text.includes(key)) {
            try {
              answer = JSON.parse(text)
            } catch {}
          }
          const row = {
            seq,
            id,
            promptHash,
            input,
            output,
            usdMicros,
            ms: Math.round(performance.now() - start),
            status: data.status,
            answer,
          }
          append(part, row)
          rows.push(row)
          record({ seq, input, output, usdMicros })
          if (rows.length % 10 === 0 || rows.length === jobs.length)
            console.log(name, rows.length, "of", jobs.length, balance(events))
        } catch (e) {
          failure = e
        }
      }
    }
    await Promise.all(Array.from({ length: 12 }, worker))
    if (failure) throw failure
    assert.equal(rows.length, jobs.length)
    rows.sort((a, b) => a.id.localeCompare(b.id))
    const output = JSON.stringify(rows) + "\n"
    writeFileSync(dest, output, { flag: "wx", mode: 0o600 })
    console.log("Answers", hash(output))
  } finally {
    closeSync(fd)
    unlinkSync(lock)
  }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  await run(...process.argv.slice(2))
