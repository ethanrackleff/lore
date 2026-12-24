import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
import { decisionFields } from "../../../src/core/ingest/representation.js"
import { cases as pilot, git, plan } from "./click.mjs"
import { checkDrafts, draftText } from "./memory-drafts.mjs"
import { auditPaired, groups, runPaired } from "./paired.mjs"
import { compare, summarizeTrials } from "./report.mjs"
import { decisions, verifyVault } from "./vault.mjs"

const read = (file) => JSON.parse(readFileSync(file, "utf8"))
const local = (file) => read(new URL(file, import.meta.url))
const study = local("study.json")
const refs = [...decisions, ...study.decisions]
export const formats = ["none", "unrelated", "original", "prose", "structured"]

export function checkTargets(manifest) {
  const tasks = [...manifest.calibration, ...manifest.cases]
  const previous = [...pilot, ...study.cases]
  const used = new Set([
    3015,
    3043,
    ...previous.flatMap((r) => [r.issue, r.pr]),
    ...refs.map((r) => r.pr),
  ])
  for (const task of tasks) {
    assert(!used.has(task.issue) && !used.has(task.pr), "Repeated target")
    assert(!previous.some((c) => c.fix === task.fix), "Repeated fix")
    assert(task.red > 0 && task.tests.length && task.ranges.length)
    assert.equal(task.issue === task.pr, task.reportKind === "pull")
    used.add(task.issue)
    used.add(task.pr)
  }
  assert.equal(new Set(tasks.map((c) => c.fix)).size, tasks.length)
}

export function notesFor(original, memory, other) {
  assert.notEqual(original.id, other.id)
  return {
    none: null,
    unrelated: { id: other.id, synopsis: draftText(other.memory) },
    original: { id: original.id, synopsis: original.synopsis },
    prose: {
      id: original.id,
      synopsis: decisionFields(memory)
        .map(([, value]) => value)
        .join(" "),
    },
    structured: { id: original.id, synopsis: draftText(memory) },
  }
}

export function formatPlan(repo, snapshot, manifest, calibration) {
  checkTargets(manifest)
  const tasks = calibration ? manifest.calibration : manifest.cases
  assert(tasks.length, "No cases")
  const inventory = verifyVault(snapshot, [], refs)
  const drafts = checkDrafts(local("memory-drafts.json"), refs, (sha, path) =>
    git(repo, "show", sha + ":" + path)
  )
  const byPR = new Map(
    [...inventory].map(([id, ref]) => [
      ref.pr,
      {
        ...ref,
        id,
        memory: drafts.get(ref.pr).memory,
        synopsis: snapshot.hits[""].find((r) => r.id === id).synopsis,
      },
    ])
  )
  const assigned = new Map()
  const jobs = plan(
    repo,
    (task) => {
      const title = git(repo, "show", "-s", "--format=%s", task.fix)
      assert(
        title.includes("(#" + task.pr + ")") ||
          title.includes("Merge pull request #" + task.pr + " "),
        "Wrong fix for " + task.pr
      )
      function earlier(pr) {
        const ref = byPR.get(pr)
        assert(
          ref && Date.parse(ref.date) < Date.parse(task.opened),
          "Ineligible prior " + pr
        )
        assert.equal(
          Date.parse(git(repo, "show", "-s", "--format=%cI", ref.sha).trim()),
          Date.parse(ref.date)
        )
        git(repo, "merge-base", "--is-ancestor", ref.sha, task.base)
        return ref
      }
      const prior = earlier(task.prior)
      assert.equal(prior.sha, task.memory)
      assert.equal(Date.parse(prior.date), Date.parse(task.priorMerged))
      const notes = calibration
        ? { none: null }
        : notesFor(prior, prior.memory, earlier(task.unrelated))
      assigned.set(
        task.issue,
        Object.fromEntries(
          Object.entries(notes).map(([arm, note]) => [arm, note?.id ?? null])
        )
      )
      return notes
    },
    tasks
  )
  const requests = groups(jobs).length
  assert.equal(requests, tasks.length * 3 * (calibration ? 1 : formats.length))
  const fingerprint = createHash("sha256")
    .update(JSON.stringify([tasks, jobs.map((j) => [j.id, j.promptHash])]))
    .digest("hex")
  return { tasks, jobs, assigned, fingerprint }
}

export function formatReport(
  data,
  grades,
  { tasks, assigned, fingerprint },
  calibration
) {
  const arms = calibration ? ["none"] : formats
  const results = summarizeTrials(data, grades, tasks, arms, ({ issue, unrelated }) => ({
    memoryIds: assigned.get(issue),
    details: { unrelatedPR: unrelated },
  }))
  if (calibration) return { fingerprint, ...results, paired: {} }
  const { issues } = results
  const byIssue = new Map(grades.cases.map((c) => [c.issue, c.rows]))
  const regressions = issues.map(({ issue }) =>
    Object.fromEntries(
      ["structured", "none"].map((arm) => [
        arm,
        byIssue
          .get(issue)
          .filter(
            (r) => r.id.endsWith("-" + arm) && r.failure === "tests" && r.broken.length
          ).length,
      ])
    )
  )
  const paired = {
    structuredMinusOriginal: compare(issues, "structured", "original"),
    structuredMinusProse: compare(issues, "structured", "prose"),
    proseMinusOriginal: compare(issues, "prose", "original"),
    structuredMinusNone: compare(issues, "structured"),
    structuredMinusUnrelated: compare(issues, "structured", "unrelated"),
    originalMinusNone: compare(issues, "original"),
    unrelatedMinusNone: compare(issues, "unrelated"),
  }
  const { wins, ties, losses, percentagePoints, ci95 } = compare(
    regressions,
    "structured"
  )
  return {
    fingerprint,
    ...results,
    paired,
    regressionIncreaseOverNone: {
      more: wins,
      ties,
      fewer: losses,
      percentagePoints,
      ci95,
    },
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [repo, snapshot, subset, mode, file, arg] = process.argv.slice(2)
  assert(["calibration", "cases"].includes(subset))
  const calibration = subset === "calibration"
  const batch = formatPlan(repo, read(snapshot), local("formats.json"), calibration)
  const { jobs, tasks, fingerprint } = batch
  if (mode === "--preview") {
    console.log(
      JSON.stringify(
        {
          fingerprint,
          issues: tasks.map((c) => c.issue),
          requests: jobs.length,
          reserveUSD: (jobs.length * 3) / 100,
          maxBytes: Math.max(
            ...jobs.map((j) => Buffer.byteLength(j.body.input + j.body.instructions))
          ),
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
    if (mode === "--report") {
      const report = formatReport(readFileSync(file), read(arg), batch, calibration)
      console.log(JSON.stringify(report, null, 2))
    }
  } else throw Error("Expected --preview, --openai, --resume, --audit or --report")
}
