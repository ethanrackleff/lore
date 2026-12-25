import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { allowance, balance, cost } from "../review/run.mjs"

const root = process.argv[2]
const read = (file) => readFileSync(join(root, file))
const sha = (data) => createHash("sha256").update(data).digest("hex")
const records = (file) =>
  read(file)
    .toString()
    .trim()
    .split("\n")
    .map((x) => JSON.parse(x))
const bytes = read("chronology.json")
const plan = JSON.parse(bytes)
const digest = sha(bytes)
assert.equal(digest, "3d517fd0bd1153a772e6d5a68590172cb639d1f1b73ebe20fb899f59c493c08c")
const events = records("../review/usage.jsonl")
balance(events)
const followup = new Set(
  events.filter((e) => /^(prevention|gaps|pull-requests)\//.test(e.id)).map((e) => e.seq)
)
const journal = events.filter((e) => !followup.has(e.seq))
const previous = journal.slice(0, 1128)
assert.equal(
  sha(previous.map((e) => JSON.stringify(e) + "\n").join("")),
  "42e7a9727769980495d89c1bb74bf05210eec921b5f967522da6d4712dfb419a"
)
const stats = balance(journal)
const current = journal.slice(previous.length)
const debits = new Map(current.filter((x) => x.reserve).map((x) => [x.seq, x]))
const receipts = new Map(current.filter((x) => !x.reserve).map((x) => [x.seq, x]))
const attempts = JSON.parse(read("chronology-answers.json"))
const checkpoint = records("chronology.partial").sort((a, b) => a.id.localeCompare(b.id))
assert.deepEqual(checkpoint, attempts)
const jobs = new Map(plan.map((x) => [x.id, x.body]))
assert.equal(jobs.size, 306)
const usage = {}
for (const row of attempts) {
  const { id, seq, input, output, promptHash, usdMicros, ms } = row
  const body = jobs.get(id)
  assert(body && promptHash === sha(JSON.stringify(body)))
  assert.deepEqual(debits.get(seq), { seq, id, promptHash, reserve: allowance(body) })
  assert.deepEqual(receipts.get(seq), { seq, input, output, usdMicros })
  assert.equal(usdMicros, cost(input, output))
  const arm = id.split("/")[3]
  const u = (usage[arm] ??= { requests: 0, input: 0, output: 0, usdMicros: 0, ms: 0 })
  u.requests++
  u.input += input
  u.output += output
  u.usdMicros += usdMicros
  u.ms += ms
  jobs.delete(id)
}
assert.equal(jobs.size, 0)
assert.equal(receipts.size, attempts.length)
assert.equal(debits.size - attempts.length, stats.pending)
assert.equal(
  stats.charged - balance(previous).charged,
  usage.none.usdMicros + usage.history.usdMicros
)
assert(stats.remaining >= 0)
const held = [...debits.values()].filter((e) => !receipts.has(e.seq))
for (const e of held) {
  const initial = plan.find((x) => x.id === e.id)
  assert(initial)
  const body = {
    ...initial.body,
    input: initial.body.input.replace(/\nReturn JSON\.$/, ""),
  }
  assert.equal(sha(JSON.stringify(body)), e.promptHash)
  assert.equal(allowance(body), e.reserve)
}
console.log(
  JSON.stringify(
    {
      plan: digest,
      answers: sha(read("chronology-answers.json")),
      usage,
      prior: balance(previous).charged,
      combined: stats,
    },
    null,
    2
  )
)
