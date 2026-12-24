import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
import { git } from "./click.mjs"
import { batch, history, position, tasks } from "./contrast.mjs"
import { expandedRankings } from "./expanded.mjs"
import { auditPaired } from "./paired.mjs"
import { compare, summarizeTrials } from "./report.mjs"
import { verifyVault } from "./vault.mjs"

const arms = ["none", "unrelated", "selected"]
const byArm = (fn) => Object.fromEntries(arms.map((arm) => [arm, fn(arm)]))
const rows = (data) =>
  data
    .toString()
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line))
const valid = (r) => r.status === "completed" && ["A", "B"].includes(r.edits)

function rankings(repo, snapshot) {
  const inventory = verifyVault(snapshot, [], history)
  const records = snapshot.hits[""].map((m) => ({ ...m, pr: inventory.get(m.id).pr }))
  const reports = tasks.map(({ issue, base, problem, opened }) => {
    const ancestors = new Set(git(repo, "rev-list", base).trim().split("\n"))
    const eligible = history
      .filter((d) => Date.parse(d.date) < Date.parse(opened) && ancestors.has(d.sha))
      .map((d) => d.pr)
    return { issue, problem, eligible }
  })
  return [records, [...records].reverse()].map((list) =>
    expandedRankings(list, reports).map(({ issue, rank }, i) => ({
      issue,
      first: rank[0] ?? null,
      position: rank.indexOf(tasks[i].prior) + 1 || null,
    }))
  )
}

export function scoreContrast(writes, choices, upstream, focused, cases = tasks) {
  assert.equal(focused.sha256, upstream.sha256, "Mismatched focused scores")
  const answers = new Map(rows(writes).map((r) => [r.id, r]))
  const ballots = new Map(choices.map((r) => [r.id, r]))
  assert.equal(ballots.size, cases.length * 9)
  assert.equal(choices.length, ballots.size)
  assert.equal(Object.keys(focused.results).length, cases.length)
  const repairs = summarizeTrials(writes, upstream, cases, arms, ({ issue }) => ({
    memoryIds: byArm((arm) => answers.get(issue + "-1-" + arm).memoryId),
  }))
  const scores = new Map(upstream.cases.flatMap((c) => c.rows.map((r) => [r.id, r])))
  const totals = byArm(() => ({
    visible: 0,
    both: 0,
    strict: 0,
    correct: 0,
    correctA: 0,
    correctB: 0,
    invalidChoices: 0,
    matched: 0,
    matchedCorrect: 0,
    input: 0,
    output: 0,
    ms: 0,
  }))
  const issues = cases.map(({ issue, prior }, i) => {
    const checks = focused.results[issue]
    assert.equal(Object.keys(checks).length, 9)
    const both = byArm(() => 0)
    const correct = byArm(() => 0)
    const strict = byArm(() => 0)
    for (const n of [1, 2, 3]) {
      const ids = byArm((arm) => [issue, n, arm].join("-"))
      const matched = arms.every((arm) => valid(ballots.get(ids[arm])))
      const expected = position(issue, n)
      for (const arm of arms) {
        const id = ids[arm]
        const choice = ballots.get(id)
        assert.equal(choice.memoryId, answers.get(id).memoryId)
        assert(!choice.reusedFrom && !answers.get(id).reusedFrom)
        const stats = totals[arm]
        for (const key of ["input", "output", "ms"]) {
          assert(Number.isSafeInteger(choice[key]) && choice[key] >= 0)
          stats[key] += choice[key]
        }
        const result = checks[id]
        assert(
          result.length === 2 &&
            result.every((s) =>
              ["pass", "assertion", "invalid", "timeout", "error"].includes(s)
            )
        )
        if (result[0] === "pass") {
          stats.visible++
          if (result[1] === "pass") {
            stats.both++
            both[arm]++
            if (scores.get(id).passed) {
              stats.strict++
              strict[arm]++
            }
          }
        }
        if (matched) stats.matched++
        if (!valid(choice)) stats.invalidChoices++
        else if (choice.edits === expected) {
          correct[arm]++
          stats.correct++
          stats["correct" + expected]++
          if (matched) stats.matchedCorrect++
        }
      }
    }
    return { issue, prior, both, correct, strict, upstream: repairs.issues[i] }
  })
  const contrasts = {}
  for (const metric of ["both", "correct", "strict", "upstream"]) {
    const counts = issues.map((row) => row[metric])
    contrasts[metric] = {
      vsNone: compare(counts, "selected"),
      vsUnrelated: compare(counts, "selected", "unrelated"),
    }
  }
  return { totals, repairs: repairs.conditions, issues, contrasts }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [repo, prefix] = process.argv.slice(2)
  const read = (suffix) => readFileSync(prefix + "-" + suffix)
  const snapshot = JSON.parse(read("snapshot.json"))
  const plans = {}
  for (const kind of ["write", "choose"]) {
    const { jobs, fingerprint } = batch(repo, snapshot, kind)
    auditPaired(jobs, prefix + "-" + kind + ".jsonl", console.error)
    plans[kind] = fingerprint
  }
  const report = scoreContrast(
    read("write.jsonl"),
    rows(read("choose.jsonl")),
    JSON.parse(read("upstream.json")),
    JSON.parse(read("focused.json"))
  )
  const [ranking, reversed] = rankings(repo, snapshot)
  console.log(JSON.stringify({ plans, ...report, ranking, reversed }, null, 2))
}
