import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { formatPlan, formatReport } from "./formats.mjs"
import { auditPaired } from "./paired.mjs"
import { compare, summarize } from "./report.mjs"
import { decisions, vaultPlan } from "./vault.mjs"

const read = (path) => JSON.parse(readFileSync(path, "utf8"))
const local = (name) => read(new URL(name, import.meta.url))
const digest = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex")
const reviewers = ["A", "B", "C"]
const labels = ["protect", "repeat", "adjacent", "unrelated"]
const pairId = (problem, note) => digest([problem, note]).slice(0, 12)
const study = local("study.json")
const formats = local("formats.json")
const verifiedGrades = {
  retrieval: "88621ead81c0ba8e8081708b700e9e2ac4833e0e06575119adc07ceafce053ca",
  formats: "1705d8c9b852201f07b335d7b9f2429945489c361f6f31621c8c4e0ea145d36f",
}

export function collectPairs(batches) {
  const pairs = new Map()
  for (const { tasks, jobs, arms } of batches) {
    const problems = new Map(tasks.map((t) => [t.issue, t.problem]))
    for (const { issue, repeat, condition, note } of jobs) {
      if (repeat !== 1 || !arms.includes(condition) || !note) continue
      const problem = problems.get(issue)
      assert(problem)
      const id = pairId(problem, note)
      const pair = { id, problem, note }
      if (pairs.has(id)) assert.deepEqual(pairs.get(id), pair)
      pairs.set(id, pair)
    }
  }
  return [...pairs.values()].sort((a, b) => a.id.localeCompare(b.id))
}

function plans(repo, snapshot) {
  const retrieval = vaultPlan(repo, snapshot, study.cases, [
    ...decisions,
    ...study.decisions,
  ])
  const presentation = formatPlan(repo, snapshot, formats, false)
  return [
    {
      name: "retrieval",
      tasks: study.cases,
      jobs: retrieval.jobs,
      arms: ["lore", "ideal"],
    },
    {
      name: "formats",
      tasks: formats.cases,
      jobs: presentation.jobs,
      arms: ["original", "structured", "unrelated"],
      plan: presentation,
    },
  ]
}

function packet(pairs, reviewer) {
  const order = (p) => digest([reviewer, p.id])
  return [...pairs].sort((a, b) => order(a).localeCompare(order(b)))
}

export function validateRatings(pairs, ratings, expectedDigest) {
  assert.equal(digest(ratings), expectedDigest, "Ratings changed since review")
  assert.deepEqual(Object.keys(ratings), reviewers)
  const votes = new Map(pairs.map(({ id }) => [id, []]))
  for (const name of reviewers) {
    const rows = ratings[name]
    assert.deepEqual(
      rows.map(([id]) => id),
      packet(pairs, name).map((p) => p.id),
      "Missing, duplicate, changed or reordered pairs"
    )
    for (const [id, label, reason] of rows) {
      assert(
        labels.includes(label) && typeof reason === "string" && reason.trim().length > 0,
        "Unknown rating or missing rationale"
      )
      votes.get(id).push(label)
    }
  }
  return new Map(
    [...votes].map(([id, labels]) => {
      const count = labels.filter((x) => x === "protect").length
      return [id, { labels, count, supply: count >= 2 }]
    })
  )
}

const metrics = [
  "successes",
  "regressions",
  "invalid",
  "collectionFailures",
  "timeouts",
  "input",
  "output",
  "ms",
]

function totals(rows, policy) {
  return Object.fromEntries(
    metrics.map((field) => [
      field,
      rows.reduce((sum, row) => sum + row[policy][field], 0),
    ])
  )
}

function difference(rows, a, b) {
  if (!rows.length) return null
  return Object.fromEntries(
    ["successes", "regressions"].map((field) => [
      field,
      compare(
        rows.map((r) => ({ left: r[a][field], right: r[b][field] })),
        "left",
        "right"
      ),
    ])
  )
}

function randomSelection(rows) {
  const count = rows.filter((row) => row.supply).length
  const target = totals(rows, "selective")
  const baseline = totals(rows, "none")
  const deltas = rows.map(({ always, none }) => ({
    repairs: always.successes - none.successes,
    regressions: always.regressions - none.regressions,
  }))
  const result = { subsets: 0, repairsAtLeast: 0, regressionsAtMost: 0, both: 0 }
  function visit(start, remaining, repairs, regressions) {
    if (!remaining) {
      result.subsets++
      const goodRepairs = repairs >= target.successes
      const goodRegressions = regressions <= target.regressions
      if (goodRepairs) result.repairsAtLeast++
      if (goodRegressions) result.regressionsAtMost++
      if (goodRepairs && goodRegressions) result.both++
      return
    }
    for (let i = start; i <= rows.length - remaining; i++) {
      const d = deltas[i]
      visit(i + 1, remaining - 1, repairs + d.repairs, regressions + d.regressions)
    }
  }
  visit(0, count, baseline.successes, baseline.regressions)
  return result
}

export function comparePolicies(rows) {
  assert(rows.length && new Set(rows.map((row) => row.issue)).size === rows.length)
  const trials = rows.map((row) => {
    assert.equal(typeof row.supply, "boolean")
    return { ...row, selective: row.supply ? row.always : row.none }
  })
  function group(supply) {
    const members = trials.filter((row) => row.supply === supply)
    return {
      tasks: members.length,
      none: totals(members, "none"),
      always: totals(members, "always"),
      noteMinusNone: difference(members, "always", "none"),
    }
  }
  return {
    none: totals(trials, "none"),
    always: totals(trials, "always"),
    selective: totals(trials, "selective"),
    shown: group(true),
    withheld: group(false),
    selectiveMinusAlways: difference(trials, "selective", "always"),
    selectiveMinusNone: difference(trials, "selective", "none"),
    sameCount: randomSelection(trials),
    rows,
  }
}

function auditBatch(batch, directory, snapshot) {
  const retrieval = batch.name === "retrieval"
  const path = join(
    directory,
    retrieval ? "click-study-answers.jsonl" : "click-formats.jsonl"
  )
  const grades = read(
    join(directory, retrieval ? "click-study-verified.json" : "click-formats-grades.json")
  )
  assert.equal(
    digest(grades),
    verifiedGrades[batch.name],
    "Expected the frozen two-seed grades"
  )
  auditPaired(batch.jobs, path, console.error)
  const data = readFileSync(path)
  const report = retrieval
    ? summarize(data, grades, snapshot, batch.tasks)
    : formatReport(data, grades, batch.plan, false)
  return { stats: trialStats(data, grades), report }
}

export function trialStats(data, grades) {
  const answers = new Map(
    data
      .toString()
      .trim()
      .split("\n")
      .map((line) => {
        const row = JSON.parse(line)
        return [row.id, row]
      })
  )
  const scores = new Map(grades.cases.map((c) => [c.issue, c.rows]))
  function stats(issue, arm) {
    const rows = scores.get(issue).filter((row) => row.id.endsWith("-" + arm))
    assert.equal(rows.length, 3)
    const result = Object.fromEntries(metrics.map((key) => [key, 0]))
    for (const row of rows) {
      const answer = answers.get(row.id)
      const source = answer.reusedFrom ? answers.get(answer.reusedFrom) : answer
      for (const field of ["input", "output", "ms"]) result[field] += source[field]
      if (row.passed) result.successes++
      else if (row.failure === "tests")
        result.regressions += Number(row.broken.length > 0)
      else if (row.failure === "collection") result.collectionFailures++
      else if (row.failure === "timeout") result.timeouts++
      else result.invalid++
    }
    return result
  }
  return stats
}

function replay(batch, directory, snapshot, votes) {
  const { stats, report } = auditBatch(batch, directory, snapshot)
  return Object.fromEntries(
    batch.arms.map((arm) => {
      const rows = batch.tasks.map(({ issue, problem }) => {
        const jobs = batch.jobs.filter((j) => j.issue === issue && j.condition === arm)
        assert.equal(jobs.length, 3)
        const note = jobs[0].note
        assert(jobs.every((j) => j.note === note))
        const id = note ? pairId(problem, note) : null
        const vote = id ? votes.get(id) : { labels: [], count: 0, supply: false }
        assert(vote)
        return {
          issue,
          id,
          ...vote,
          none: stats(issue, "none"),
          always: stats(issue, arm),
        }
      })
      const result = comparePolicies(rows)
      for (const field of metrics) {
        assert.equal(result.none[field], report.conditions.none[field])
        assert.equal(result.always[field], report.conditions[arm][field])
      }
      return [arm, result]
    })
  )
}

function main() {
  const [repo, directory, mode, arg] = process.argv.slice(2)
  const snapshot = read(join(directory, "click-study-snapshot.json"))
  const batches = plans(repo, snapshot)
  const pairs = collectPairs(batches)
  if (mode === "--packet" && reviewers.includes(arg)) {
    console.log(
      packet(pairs, arg)
        .map((p) => JSON.stringify(p))
        .join("\n")
    )
    return
  }
  if (mode === "--freeze") {
    const ratings = Object.fromEntries(
      reviewers.map((name) => [name, read(join(arg, "votes-" + name + ".json"))])
    )
    validateRatings(pairs, ratings, digest(ratings))
    console.error("Ratings SHA-256", digest(ratings))
    console.log(JSON.stringify(ratings, null, 2))
    return
  }
  if (mode === "--score") {
    const votes = validateRatings(pairs, local("usefulness-ratings.json"), arg)
    const counts = [0, 1, 2, 3].map(
      (n) => [...votes.values()].filter((v) => v.count === n).length
    )
    const unanimousLabels = [...votes.values()].filter(
      (v) => new Set(v.labels).size === 1
    ).length
    const results = Object.fromEntries(
      batches.map((b) => [b.name, replay(b, directory, snapshot, votes)])
    )
    console.log(
      JSON.stringify({ digest: arg, counts, unanimousLabels, ...results }, null, 2)
    )
    return
  }
  throw Error("Expected --packet A|B|C, --freeze directory or --score digest")
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) main()
