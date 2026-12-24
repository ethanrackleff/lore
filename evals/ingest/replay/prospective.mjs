import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
import { cases as pilot, git, plan } from "./click.mjs"
import { auditPaired, groups, runPaired } from "./paired.mjs"
import { summarizeTrials } from "./report.mjs"
import { comparePolicies, trialStats, validateRatings } from "./usefulness.mjs"
import { decisions, selectHistory, terms, verifyVault } from "./vault.mjs"

const read = (file) => JSON.parse(readFileSync(file, "utf8"))
const local = (name) => read(new URL(name, import.meta.url))
const digest = (data) => createHash("sha256").update(JSON.stringify(data)).digest("hex")
const study = local("study.json")
const formats = local("formats.json")
const approved = [...decisions, ...study.decisions]
const freeze = "27c3fe12d7d8c75aff321c749a816f9ec9d97c511cbb2c0861ec57e2e68c73f9"

export function verifySelection({ cases, excluded }, ballot) {
  assert.equal(digest(ballot), freeze, "Report or vote changed after review")
  const earlier = [...pilot, ...study.cases, ...formats.cases, ...formats.calibration]
  const used = new Set([
    ...earlier.flatMap((t) => [t.issue, t.pr]),
    ...approved.map((d) => d.pr),
  ])
  const fixes = new Set(earlier.map((c) => c.fix))
  const selected = ballot.matches
    .filter((m) => !Object.hasOwn(excluded, m.issue))
    .slice(0, 10)
  assert.equal(cases.length, 10)
  assert.deepEqual(
    cases.map(({ issue, prior, id }) => ({ issue, prior, id })),
    selected
  )
  for (const c of cases) {
    const frozen = ballot.pool.find((p) => p.issue === c.issue)
    for (const [k, v] of Object.entries(frozen))
      assert.equal(c[k], v, "Changed task " + c.issue)
    assert(!used.has(c.issue) && !used.has(c.pr) && !fixes.has(c.fix), "Overlapping task")
    used.add(c.issue)
    used.add(c.pr)
    fixes.add(c.fix)
    assert(c.red > 0 && c.tests.length && c.ranges.length)
  }
}

export function prospectivePlan(repo, snapshot, manifest, ballot) {
  verifySelection(manifest, ballot)
  const inventory = verifyVault(snapshot, ballot.pool, approved)
  const hits = snapshot.hits
  for (const q of new Set(ballot.pool.flatMap((c) => terms(c.problem)))) {
    const expected = hits[""].filter((m) =>
      [m.title, m.synopsis, m.keywords].some((s) => s.toLowerCase().includes(q))
    )
    assert.deepEqual(hits[q], expected, "Incomplete or reordered inventory match")
  }
  const selected = new Map()
  const pairs = []
  const matches = []
  for (const c of ballot.pool) {
    const ancestors = new Set(git(repo, "rev-list", c.base).trim().split("\n"))
    const eligible = new Map(
      [...inventory]
        .filter(
          ([, ref]) =>
            Date.parse(ref.date) < Date.parse(c.opened) && ancestors.has(ref.sha)
        )
        .map(([id, ref]) => [id, ref.pr])
    )
    if (!eligible.size) continue
    const {
      notes: { lore },
    } = selectHistory(c, hits, eligible)
    if (!lore) continue
    const id = digest([c.problem, lore.synopsis]).slice(0, 12)
    selected.set(c.issue, lore)
    matches.push({ issue: c.issue, prior: eligible.get(lore.id), id })
    pairs.push({ id, problem: c.problem, note: lore.synopsis })
  }
  assert.deepEqual(matches, ballot.matches, "Frozen retrieval changed")
  const votes = validateRatings(pairs, ballot.ratings, digest(ballot.ratings))
  const jobs = plan(
    repo,
    (c) => {
      const lore = selected.get(c.issue)
      const ref = inventory.get(lore.id)
      assert.equal(c.memory, ref.sha)
      assert.equal(Date.parse(c.priorMerged), Date.parse(ref.date))
      assert.equal(
        Date.parse(git(repo, "show", "-s", "--format=%cI", c.memory).trim()),
        Date.parse(ref.date)
      )
      const title = git(repo, "show", "-s", "--format=%s", c.fix)
      assert(
        title.includes("(#" + c.pr + ")") ||
          title.includes("Merge pull request #" + c.pr + " ")
      )
      return { none: null, lore }
    },
    manifest.cases
  )
  assert.equal(groups(jobs).length, 60)
  const fingerprint = digest([
    freeze,
    manifest,
    jobs.map(({ id, promptHash }) => [id, promptHash]),
  ])
  return { fingerprint, jobs, selected, votes, cases: manifest.cases }
}

export function prospectiveReport(data, grades, { cases, selected, votes, fingerprint }) {
  const { conditions, actual } = summarizeTrials(
    data,
    grades,
    cases,
    ["none", "lore"],
    ({ issue }) => ({
      memoryIds: { none: null, lore: selected.get(issue).id },
    })
  )
  const stats = trialStats(data, grades)
  const results = comparePolicies(
    cases.map(({ issue, id, prior }) => ({
      issue,
      prior,
      ...votes.get(id),
      none: stats(issue, "none"),
      always: stats(issue, "lore"),
    }))
  )
  for (const field of Object.keys(results.none)) {
    assert.equal(results.none[field], conditions.none[field])
    assert.equal(results.always[field], conditions.lore[field])
  }
  return { fingerprint, actual, ...results }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [repo, snapshot, mode, file, arg] = process.argv.slice(2)
  const batch = prospectivePlan(
    repo,
    read(snapshot),
    local("prospective.json"),
    local("prospective-ratings.json")
  )
  const { jobs, fingerprint } = batch
  if (mode === "--preview") {
    console.log(
      JSON.stringify(
        {
          fingerprint,
          requests: jobs.length,
          reserveUSD: (jobs.length * 3) / 100,
          maxBytes: Math.max(
            ...jobs.map((j) => Buffer.byteLength(j.body.instructions + j.body.input))
          ),
          tasks: batch.cases.map(({ issue, prior, id }) => ({
            issue,
            prior,
            show: batch.votes.get(id).supply,
          })),
        },
        null,
        2
      )
    )
  } else if (mode === "--openai" || mode === "--resume") {
    assert.equal(arg, fingerprint, "Pass the frozen preview fingerprint")
    await runPaired(jobs, file, mode === "--resume")
  } else if (mode === "--audit" || mode === "--report") {
    auditPaired(jobs, file, console.error)
    if (mode === "--report")
      console.log(
        JSON.stringify(prospectiveReport(readFileSync(file), read(arg), batch), null, 2)
      )
  } else throw Error("Expected --preview, --openai, --resume, --audit or --report")
}
