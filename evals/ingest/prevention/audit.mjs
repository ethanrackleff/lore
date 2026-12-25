import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { allowance, balance, cost } from "../review/run.mjs"

const [root, study = "prevention"] = process.argv.slice(2)
const studies = {
  prevention: [
    360,
    1752,
    "0bc9d5a31e9529d92413191186b58d97d8743de771e5732016a0dd7669522f7e",
    "ee9e656c7a9bacf17e9b3884c9d92819ed465a53305031b7fdb11de799ca82c7",
  ],
  gaps: [
    144,
    2472,
    "b60468c3d52d69e6b02e93890f0be647a8a9bb30244b5847176a49d9ffeab87d",
    "bbde2ccab2bec155f99b3265e0e28f0a0c239c720a9dd9cf7dbdd4f69e8165e5",
  ],
  "pull-requests": [
    240,
    2760,
    "edb0bc4ba9e53ed7c443c924e89e982cfefed33a3b3e29bf253a36e847c625d5",
    "a7b1f7efdd3a7c21c08fc8b71ffab94db99bcec2b769b7d5eaf97b52e00d24af",
  ],
}
assert(Object.hasOwn(studies, study))
const [count, offset, priorHash, planHash] = studies[study]
const read = (name) => readFileSync(join(root, name))
const hash = (data) => createHash("sha256").update(data).digest("hex")
const records = (file) =>
  read(file)
    .toString()
    .trimEnd()
    .split("\n")
    .map((x) => JSON.parse(x))
const full = records("../review/usage.jsonl")
assert(balance(full).remaining >= 0)
const previous = full.slice(0, offset)
assert.equal(hash(previous.map((e) => JSON.stringify(e) + "\n").join("")), priorHash)
const later = new Set(Object.keys(studies).slice(Object.keys(studies).indexOf(study) + 1))
const skip = new Set(full.filter((e) => later.has(e.id?.split("/")[0])).map((e) => e.seq))
const events = full.filter((e) => !skip.has(e.seq))
const plan = read(study + ".json")
assert.equal(hash(plan), planHash)
const jobs = new Map(JSON.parse(plan).map((j) => [j.id, j.body]))
assert.equal(jobs.size, count)
const output = read(study + "-answers.json")
const rows = JSON.parse(output)
assert.deepEqual(
  rows,
  records(study + ".partial").sort((a, b) => a.id.localeCompare(b.id))
)
const ledger = events.slice(previous.length)
const grants = new Map(ledger.filter((x) => x.reserve).map((x) => [x.seq, x]))
const receipts = new Map(ledger.filter((x) => !x.reserve).map((x) => [x.seq, x]))
const usage = {}
for (const { id, seq, promptHash, usdMicros, input, output, ms } of rows) {
  const job = jobs.get(id)
  assert(job && hash(JSON.stringify(job)) === promptHash)
  assert.deepEqual(grants.get(seq), { seq, id, promptHash, reserve: allowance(job) })
  assert.deepEqual(receipts.get(seq), { seq, input, output, usdMicros })
  assert.equal(cost(input, output), usdMicros)
  assert(output <= job.max_output_tokens)
  const [, project, , arm] = id.split("/")
  const totals = (usage[project + "-" + arm] ??= {
    requests: 0,
    input: 0,
    output: 0,
    usdMicros: 0,
    ms: 0,
  })
  for (const [k, v] of Object.entries({ requests: 1, input, output, usdMicros, ms }))
    totals[k] += v
  jobs.delete(id)
}
const combined = balance(events)
const before = balance(previous)
assert.equal(jobs.size, 0)
assert.equal(receipts.size, count)
assert.equal(grants.size - receipts.size, combined.pending - before.pending)
assert.equal(
  combined.charged - before.charged,
  rows.reduce((s, r) => s + r.usdMicros, 0)
)
assert(combined.remaining >= 0)
console.log(
  JSON.stringify(
    { plan: hash(plan), answers: hash(output), usage, before, combined },
    null,
    2
  )
)
