import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"

const arms = ["none", "lore", "ideal"]
const repeats = 3
const samples = 10_000
const seed = 936

export function compare(issues, arm, baseline = "none") {
  const differences = issues.map((r) => r[arm] - r[baseline])
  const points = (sum) => (100 * sum) / (differences.length * repeats)
  let state = seed
  const draws = Array.from({ length: samples }, () => {
    let sum = 0
    for (let i = 0; i < differences.length; i++) {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0
      sum += differences[Math.floor((state / 2 ** 32) * differences.length)]
    }
    return points(sum)
  }).sort((a, b) => a - b)
  return {
    wins: differences.filter((d) => d > 0).length,
    ties: differences.filter((d) => d === 0).length,
    losses: differences.filter((d) => d < 0).length,
    percentagePoints: points(differences.reduce((sum, d) => sum + d, 0)),
    ci95: [draws[samples * 0.025 - 1], draws[samples * 0.975 - 1]],
  }
}

function indexed(rows, key, count) {
  const index = new Map(rows.map((row) => [row[key], row]))
  assert(rows.length === count && index.size === count, "Incomplete or duplicate rows")
  return index
}

const usage = () => ({ requests: 0, ms: 0, input: 0, output: 0 })
function addUsage(stats, row) {
  stats.requests++
  for (const field of ["ms", "input", "output"]) {
    assert(Number.isSafeInteger(row[field]) && row[field] >= 0, "Invalid usage")
    stats[field] += row[field]
  }
}

export function summarizeTrials(data, grades, cases, arms, describeIssue) {
  assert.equal(
    createHash("sha256").update(data).digest("hex"),
    grades.sha256,
    "Answer digest mismatch"
  )
  assert.equal(grades.diagnostics, false)
  const perIssue = repeats * arms.length
  const answers = indexed(
    data
      .toString()
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line)),
    "id",
    cases.length * perIssue
  )
  const reports = indexed(grades.cases, "issue", cases.length)
  const actual = usage()
  const conditions = Object.fromEntries(
    arms.map((arm) => [
      arm,
      {
        successes: 0,
        repaired: 0,
        regressions: 0,
        invalid: 0,
        collectionFailures: 0,
        timeouts: 0,
        reused: 0,
        ...usage(),
      },
    ])
  )
  assert(cases.length && new Set(cases.map((c) => c.issue)).size === cases.length)
  const issues = cases.map((task) => {
    const { issue, prior, red } = task
    const report = reports.get(issue)
    assert(report, "Missing issue")
    assert.equal(report.red.length, red)
    const { memoryIds, details } = describeIssue(task)
    const result = { issue, prior, ...details }
    const scores = indexed(report.rows, "id", perIssue)
    for (const arm of arms) {
      const stats = conditions[arm]
      result[arm] = 0
      for (let n = 1; n <= repeats; n++) {
        const prefix = issue + "-" + n + "-"
        const id = prefix + arm
        const row = answers.get(id)
        const score = scores.get(id)
        assert(row && score, "Missing assignment " + id)
        assert.equal(row.memoryId, memoryIds[arm])
        let source = row
        if (row.reusedFrom != null) {
          source = answers.get(row.reusedFrom)
          assert(
            source && source.id.startsWith(prefix) && source.reusedFrom == null,
            "Invalid reuse"
          )
          assert.equal(row.promptHash, source.promptHash, "Reused a different prompt")
          assert.deepEqual(row.edits, source.edits)
          assert.deepEqual(
            score,
            { ...scores.get(source.id), id },
            "Reused response scored differently"
          )
          stats.reused++
        } else addUsage(actual, row)
        addUsage(stats, source)
        assert.equal(typeof score.passed, "boolean")
        if (score.passed || score.failure === "tests") {
          assert(Array.isArray(score.missed) && Array.isArray(score.broken))
          if (!score.missed.length) stats.repaired++
          if (score.broken.length) stats.regressions++
          if (score.passed) {
            assert(!score.missed.length && !score.broken.length && score.failure === null)
            result[arm]++
            stats.successes++
          }
        } else if (score.failure === "timeout") stats.timeouts++
        else if (score.failure === "collection") stats.collectionFailures++
        else stats.invalid++
      }
    }
    return result
  })
  return { conditions, actual, issues }
}

export function summarize(data, grades, snapshot, cases) {
  let traces
  const { conditions, actual, issues } = summarizeTrials(
    data,
    grades,
    cases,
    arms,
    ({ issue, prior }) => {
      traces ??= indexed(snapshot.trace, "issue", cases.length)
      const trace = traces.get(issue)
      assert(trace, "Missing issue")
      assert.equal(trace.ideal, prior)
      assert.equal(trace.selected, trace.ranked[0] ?? null)
      assert(
        trace.eligible.includes(prior) &&
          trace.ranked.every((pr) => trace.eligible.includes(pr))
      )
      assert.equal(trace.selected === null, trace.memoryId === null)
      return {
        memoryIds: { none: null, lore: trace.memoryId, ideal: trace.idealId },
        details: {
          selected: trace.selected,
          rank: trace.ranked.indexOf(prior) + 1 || null,
          eligible: trace.eligible.length,
        },
      }
    }
  )
  return {
    conditions,
    actual,
    retrieval: {
      first: issues.filter((r) => r.rank === 1).length,
      topThree: issues.filter((r) => r.rank && r.rank <= 3).length,
      missing: issues.filter((r) => r.rank === null).length,
      noResult: issues.filter((r) => r.selected === null).length,
    },
    paired: {
      samples,
      seed,
      loreMinusNone: compare(issues, "lore"),
      idealMinusNone: compare(issues, "ideal"),
    },
    issues,
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [answers, grades, snapshot] = process.argv.slice(2)
  const read = (path) => JSON.parse(readFileSync(path, "utf8"))
  const { cases } = read(new URL("study.json", import.meta.url))
  console.log(
    JSON.stringify(
      summarize(readFileSync(answers), read(grades), read(snapshot), cases),
      null,
      2
    )
  )
}
