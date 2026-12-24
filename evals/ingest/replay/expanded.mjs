import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
import { git, plan } from "./click.mjs"
import { auditPaired, groups, runPaired } from "./paired.mjs"
import { compare, summarizeTrials } from "./report.mjs"
import { decisions, selectHistory, terms, verifyVault } from "./vault.mjs"

const read = (file) => JSON.parse(readFileSync(file))
const sha = (value) => createHash("sha256").update(value).digest("hex")
function local(file, digest) {
  const bytes = readFileSync(new URL(file, import.meta.url))
  if (digest) assert.equal(sha(bytes), digest, "Changed frozen input")
  return JSON.parse(bytes)
}
const manifest = local(
  "expanded.json",
  "eceeec07e5cb06b806af42ee458d7fcba68512e71c11f97e564bd032904c0162"
)
const selection = local(
  "expanded-selection.json",
  "b2dde5f44e24bd8a17d28e289ea712fc35859bc07d8b2f3ffff34f94b84e46a6"
)
const history = [...decisions, ...local("study.json").decisions, ...selection.history]
const arms = ["none", "unrelated", "selected"]

export function expandedRankings(rows, reports = selection.reports) {
  const hits = { "": rows }
  return reports.map((report) => {
    for (const q of terms(report.problem)) {
      hits[q] ??= rows.filter((r) =>
        [r.title, r.synopsis, r.keywords].some((s) => s.toLowerCase().includes(q))
      )
    }
    const eligible = new Map(
      rows.filter((r) => report.eligible.includes(r.pr)).map((r) => [r.id, r.pr])
    )
    const { trace } = selectHistory(report, hits, eligible)
    return { issue: report.issue, rank: trace.ranked }
  })
}

export function expandedPlan(repo, snapshot) {
  const inventory = verifyVault(snapshot, [], history)
  const byPR = new Map(
    snapshot.hits[""].map((m) => {
      const { pr, sha, date } = inventory.get(m.id)
      return [pr, { ...m, pr, sha, date }]
    })
  )
  const rows = manifest.inventoryOrder.map((n) => byPR.get(n))
  assert.deepEqual(expandedRankings(rows), manifest.rankings, "Changed search result")
  const tasks = manifest.cases.map((c) => ({
    ...c,
    prior: c.note,
    priorMerged: byPR.get(c.note).date,
  }))
  const assigned = new Map()
  const jobs = plan(
    repo,
    (c) => {
      const report = selection.reports.find((r) => r.issue === c.issue)
      assert.equal(report.problem, c.problem)
      assert.equal(
        c.note,
        c.group === "ordinary"
          ? manifest.rankings.find((r) => r.issue === c.issue).rank[0]
          : report.choices[0]
      )
      assert(!report.votes[c.unrelated] && report.controlOptions.includes(c.unrelated))
      const earlier = (pr) => {
        const ref = byPR.get(pr)
        assert(
          report.eligible.includes(pr) && Date.parse(ref.date) < Date.parse(c.opened)
        )
        git(repo, "merge-base", "--is-ancestor", ref.sha, c.base)
        assert.equal(
          Date.parse(git(repo, "show", "-s", "--format=%cI", ref.sha).trim()),
          Date.parse(ref.date)
        )
        return ref
      }
      const notes = {
        none: null,
        unrelated: earlier(c.unrelated),
        selected: earlier(c.note),
      }
      assigned.set(
        c.issue,
        Object.fromEntries(arms.map((a) => [a, notes[a]?.id ?? null]))
      )
      return notes
    },
    tasks
  )
  assert.equal(groups(jobs).length, 99)
  const pilot = jobs.filter(
    (j) => j.condition === "none" && [1732, 2012, 1708, 1978].includes(j.issue)
  )
  const fingerprint = sha(
    JSON.stringify([jobs.map((j) => [j.id, j.promptHash]), pilot.map((j) => j.id)])
  )
  return { jobs, pilot, fingerprint, assigned, tasks }
}

export function expandedReport(data, grades, batch) {
  const { tasks, assigned, fingerprint } = batch
  const results = summarizeTrials(data, grades, tasks, arms, (c) => ({
    memoryIds: assigned.get(c.issue),
    details: { group: c.group, unrelated: c.unrelated },
  }))
  const rows = data
    .toString()
    .trim()
    .split("\n")
    .map((s) => JSON.parse(s))
  const samples = {}
  for (const name of ["ordinary", "targeted"]) {
    const issues = results.issues.filter((r) => r.group === name)
    const ids = new Set(issues.map((r) => r.issue))
    const scores = grades.cases.filter((c) => ids.has(c.issue)).flatMap((c) => c.rows)
    const totals = {}
    for (const arm of arms) {
      const selected = scores.filter((r) => r.id.endsWith("-" + arm))
      const used = rows.filter(
        (r) => r.id.endsWith("-" + arm) && ids.has(Number(r.id.split("-")[0]))
      )
      const sum = (k) => used.reduce((v, r) => v + r[k], 0)
      totals[arm] = {
        attempts: selected.length,
        clean: selected.filter((r) => r.passed).length,
        regressed: selected.filter((r) => r.broken?.length).length,
        invalid: selected.filter((r) => r.failure && r.failure !== "tests").length,
        incomplete: used.filter((r) => r.status === "incomplete").length,
        input: sum("input"),
        output: sum("output"),
        ms: sum("ms"),
      }
    }
    samples[name] = {
      totals,
      vsNone: compare(issues, "selected"),
      vsUnrelated: compare(issues, "selected", "unrelated"),
    }
  }
  return { ...results, samples, fingerprint }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [repo, snapshot, mode, file, arg] = process.argv.slice(2)
  const batch = expandedPlan(repo, read(snapshot))
  const { jobs, pilot, fingerprint } = batch
  if (mode === "--preview") {
    console.log(
      JSON.stringify({
        fingerprint,
        requests: jobs.length,
        pilot: pilot.length,
        maxBytes: Math.max(
          ...jobs.map((j) => Buffer.byteLength(j.body.input + j.body.instructions))
        ),
      })
    )
  } else if (["--pilot", "--finish", "--resume", "--resume-pilot"].includes(mode)) {
    assert.equal(arg, fingerprint, "Expected reviewed request plan")
    if (mode === "--finish") {
      auditPaired(pilot, file + ".pilot", console.error)
      writeFileSync(file + ".partial", readFileSync(file + ".pilot"), {
        flag: "wx",
        mode: 0o600,
      })
    }
    const small = mode.endsWith("pilot")
    await runPaired(
      small ? pilot : jobs,
      small ? file + ".pilot" : file,
      mode !== "--pilot"
    )
  } else if (mode === "--audit" || mode === "--report") {
    auditPaired(jobs, file, console.error)
    if (mode === "--report")
      console.log(
        JSON.stringify(expandedReport(readFileSync(file), read(arg), batch), null, 2)
      )
  } else throw Error("Expected preview, pilot, finish, resume, audit or report")
}
