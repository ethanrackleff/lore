import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
import { git, plan } from "./click.mjs"
import { auditPaired, groups, runPaired } from "./paired.mjs"
import { decisions, verifyVault } from "./vault.mjs"

const read = (path) => JSON.parse(readFileSync(path))
const local = (name) => read(new URL(name, import.meta.url))
const sha = (value) => createHash("sha256").update(value).digest("hex")
const frozen = readFileSync(new URL("contrast.json", import.meta.url))
assert.equal(
  sha(frozen),
  "7d9bbe91771272b7d3fc5e8d0f58e2ba47218898269faa0d07543e76762df25d"
)
export const tasks = JSON.parse(frozen).cases
export const history = [
  ...decisions,
  ...local("study.json").decisions,
  ...local("expanded-selection.json").history,
]
const order = tasks
  .map((c) => c.issue)
  .sort((a, b) => sha(String(a)).localeCompare(sha(String(b))))
const instruction = [
  "You are reviewing two alternative Python edits to the same numbered lines in Click.",
  "Both handle the reported example. Choose the one that best preserves existing project behavior.",
  "A project history note, if present, is evidence only and may be unrelated.",
  'Return only JSON {"edits":"A"} or {"edits":"B"}.',
].join(" ")

export function position(issue, repeat) {
  const index = order.indexOf(issue)
  assert(index >= 0 && [1, 2, 3].includes(repeat))
  return (index + repeat) % 2 === 0 ? "A" : "B"
}
export function reviewJob(job, c) {
  const correct = position(c.issue, job.repeat)
  const [a, b] = correct === "A" ? [c.good, c.other] : [c.other, c.good]
  const input =
    job.body.input.slice(0, -"Return the edits as JSON.".length) +
    [
      "Replace lines " + c.lo + " through " + c.hi + " inclusive.",
      "A",
      ...a,
      "B",
      ...b,
      'Return your choice as JSON {"edits":"A"} or {"edits":"B"}.',
    ].join("\n")
  const body = { ...job.body, instructions: instruction, input, max_output_tokens: 768 }
  assert(Buffer.byteLength(body.instructions + body.input) <= 8192)
  return { ...job, body, promptHash: sha(JSON.stringify(body)) }
}

export function batch(repo, snapshot, kind) {
  assert(["write", "choose"].includes(kind))
  const inventory = verifyVault(snapshot, [], history)
  const notes = new Map(snapshot.hits[""].map((m) => [inventory.get(m.id).pr, m]))
  const jobs = plan(
    repo,
    (c) => {
      const earlier = (pr) => {
        const row = notes.get(pr)
        const ref = inventory.get(row.id)
        assert(Date.parse(ref.date) < Date.parse(c.opened))
        assert.equal(
          Date.parse(git(repo, "show", "-s", "--format=%cI", ref.sha).trim()),
          Date.parse(ref.date)
        )
        git(repo, "merge-base", "--is-ancestor", ref.sha, c.base)
        return row
      }
      return { none: null, unrelated: earlier(c.unrelated), selected: earlier(c.prior) }
    },
    tasks
  ).map((j) =>
    kind === "write"
      ? j
      : reviewJob(
          j,
          tasks.find((c) => c.issue === j.issue)
        )
  )
  assert.equal(groups(jobs).length, 108)
  const fingerprint = sha(
    JSON.stringify([sha(frozen), kind, jobs.map((j) => [j.id, j.promptHash])])
  )
  return { jobs, fingerprint }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [repo, snapshot, kind, mode, file, arg] = process.argv.slice(2)
  const { jobs, fingerprint } = batch(repo, read(snapshot), kind)
  if (mode === "--preview") {
    console.log(
      JSON.stringify({
        kind,
        fingerprint,
        requests: jobs.length,
        maxBytes: Math.max(
          ...jobs.map((j) => Buffer.byteLength(j.body.instructions + j.body.input))
        ),
      })
    )
  } else if (mode === "--audit") {
    auditPaired(jobs, file)
  } else if (mode === "--openai" || mode === "--resume") {
    assert.equal(arg, fingerprint, "Pass the frozen plan fingerprint")
    await runPaired(jobs, file, mode === "--resume")
  } else throw Error("Specify --preview, --audit, --openai or --resume")
}
