import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { jobs, digest, materialize, validated } from "./plan.mjs"
import { allowance, balance, cost } from "./run.mjs"

const [click, jinja, dir, ...waves] = process.argv.slice(2)
const file = (name) => readFileSync(join(dir, name))
const data = (name) => JSON.parse(file(name + ".json"))
const records = (name) =>
  file(name)
    .toString()
    .trim()
    .split("\n")
    .map((s) => JSON.parse(s))
const frozen = data("frozen")
const cases = JSON.parse(readFileSync(new URL("cases.json", import.meta.url)))
const repos = { click, jinja }
const inventories = Object.fromEntries(
  Object.entries(repos).map(([k, r]) => [k, validated(r, k, data("inventory")[k])])
)
assert.deepEqual(
  frozen,
  cases.map((c) => materialize(c, repos[c.repo], inventories[c.repo]))
)
assert.equal(new Set(cases.map((c) => c.id)).size, 30)
const events = records("usage.jsonl")
balance(events)
const followup = new Set(
  events
    .filter((e) => /^(chronology|prevention|gaps|pull-requests)\//.test(e.id))
    .map((e) => e.seq)
)
const journal = events.filter((e) => !followup.has(e.seq))
const debits = new Map(journal.filter((e) => e.reserve).map((e) => [e.seq, e]))
const final = new Map(journal.filter((e) => !e.reserve).map((e) => [e.seq, e]))
const stats = balance(journal)
assert(stats.remaining >= 0)
const ids = new Set()
const batches = []
for (const wave of waves) {
  const tasks = frozen.filter((c) => c.wave === wave)
  const truth = data(wave + "-truth")
  const pairs = data(wave + "-pairs")
  let checkSeq = 0
  for (const c of tasks) {
    const labels = truth[c.id].labels
    const seen = new Set()
    for (const p of pairs[c.id]) {
      assert.equal(p.key, digest(p.diff).slice(0, 16))
      assert(!seen.has(labels[p.key]))
      seen.add(labels[p.key])
    }
    assert(seen.has("reference") && seen.has("variant") === Boolean(truth[c.id].choice))
    const ctl = data("controls")[c.id]
    assert(Object.values(ctl.base).includes("failure"))
    assert(Object.values(ctl.fix).every((s) => s === "pass" || s === "skipped"))
  }
  for (const stage of ["check", "variant-1", "variant-2", "variant-3", "review"]) {
    const name = wave + "-" + stage
    const attempt = Number(stage.slice(-1))
    const planned = tasks.flatMap((c) =>
      stage === "check"
        ? jobs(c, "check")
        : stage === "review"
          ? jobs(c, "review", pairs[c.id])
          : truth[c.id].attempts.length >= attempt
            ? jobs(c, "variant", [], attempt)
            : []
    )
    if (!planned.length) continue
    planned.sort((a, b) => digest("936:" + a.id).localeCompare(digest("936:" + b.id)))
    assert.deepEqual(planned, data(name))
    const answered = data(name + "-answers")
    const checkpoint = records(name + ".partial").sort((a, b) => a.id.localeCompare(b.id))
    assert.deepEqual(answered, checkpoint)
    assert.equal(planned.length, answered.length)
    const byId = new Map(planned.map((j) => [j.id, j]))
    for (const r of answered) {
      const j = byId.get(r.id)
      assert(j && !ids.has(r.id))
      ids.add(r.id)
      if (stage === "check") checkSeq = Math.max(checkSeq, r.seq)
      else assert(r.seq > checkSeq)
      assert.equal(r.promptHash, digest(JSON.stringify(j.body)))
      const { seq, id, promptHash, input, output, usdMicros } = r
      assert.deepEqual(debits.get(seq), {
        seq,
        id,
        promptHash,
        reserve: allowance(j.body),
      })
      assert.deepEqual(final.get(seq), { seq, input, output, usdMicros })
      assert.equal(usdMicros, cost(input, output))
      assert(output <= j.body.max_output_tokens)
    }
    batches.push({
      name,
      count: planned.length,
      plan: digest(file(name + ".json")),
      answers: digest(file(name + "-answers.json")),
    })
  }
}
if (waves.length === 2) assert.equal(final.size, ids.size)
console.log(
  JSON.stringify({ frozen: digest(file("frozen.json")), batches, stats }, null, 2)
)
