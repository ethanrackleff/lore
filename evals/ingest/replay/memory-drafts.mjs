import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
import { z } from "zod/v4"
import { sensitive, normalize } from "../../../src/core/ingest/evidence.js"
import { decisionFields } from "../../../src/core/ingest/representation.js"
import { engineeringMemorySchema } from "../../../src/core/ingest/types.js"
import { git, plan } from "./click.mjs"
import { decisions, vaultPlan } from "./vault.mjs"

const read = (file) => JSON.parse(readFileSync(new URL(file, import.meta.url), "utf8"))
const study = read("study.json")
const approved = [...decisions, ...study.decisions]
const location = z.strictObject({
  path: z.string().regex(/^(?:[\w-]+\/)*[\w-]+\.(?:py|rst|md)$/),
  start: z.number().int().positive(),
  end: z.number().int().positive(),
  quote: z.string().trim().min(8).max(240),
})
const draft = engineeringMemorySchema.required().extend({
  pr: z.number().int().positive(),
  evidence: z.array(location).min(1).max(3),
})

export function checkDrafts(records, refs, readBlob) {
  const inventory = new Map(refs.map((ref) => [ref.pr, ref]))
  const result = new Map()
  assert.equal(records.length, inventory.size, "Incomplete decision set")
  for (const row of records) {
    const { pr, evidence, ...memory } = draft.parse(row)
    const ref = inventory.get(pr)
    assert(ref && !result.has(pr), "Unknown or repeated decision")
    for (const text of Object.values(memory)) {
      assert(
        normalize(text) === text && !sensitive(text) && !/\n|https?:\/\//i.test(text),
        "Unsafe draft"
      )
    }
    const links = evidence.map(({ path, start, end, quote }) => {
      const lines = readBlob(ref.sha, path).trimEnd().split("\n")
      assert(
        start <= end && end <= lines.length && end - start < 40,
        "Invalid evidence range"
      )
      const compact = (s) => s.replace(/\s+/g, " ").trim()
      const excerpt = compact(lines.slice(start - 1, end).join("\n"))
      assert(
        excerpt.includes(compact(quote)),
        "Unverified quote for #" + pr + " in " + path
      )
      const target = `https://github.com/pallets/click/blob/${ref.sha}/${path}#L${start}-L${end}`
      return `[${path} L${start}–${end}](${target})`
    })
    result.set(pr, { memory, links })
  }
  return result
}

export function draftText(memory) {
  return decisionFields(memory)
    .map(([label, value]) => label + " — " + value)
    .join("\n")
}

function review(drafts) {
  const sections = [
    "# Click engineering memories for review",
    "These 23 drafts were written from earlier public Click commits. Each example links to the implementation or tests at the time. The approved Notion records and the original experiment remain unchanged.",
    "**Check #2041 first.** The old synopsis gives pending values priority over option prefixes. The historical test shows that a registered prefix can start another option. The draft follows the test.",
  ]
  for (const { pr, title, synopsis } of approved) {
    const { memory, links } = drafts.get(pr)
    const heading =
      pr === 2041 ? "Distinguish registered prefixes from punctuation in values" : title
    sections.push(
      "## [#" + pr + "](https://github.com/pallets/click/pull/" + pr + ") · " + heading,
      "**Current synopsis** — " + synopsis,
      decisionFields(memory)
        .map(([label, value]) => "- **" + label + "** — " + value)
        .join("\n"),
      links.join(" · ")
    )
  }
  return sections.join("\n\n")
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [repo, snapshotFile] = process.argv.slice(2)
  const snapshot = JSON.parse(readFileSync(snapshotFile, "utf8"))
  assert(Array.isArray(snapshot.trace), "A frozen study snapshot is required")
  const { jobs, trace } = vaultPlan(repo, snapshot, study.cases, approved)
  const drafts = checkDrafts(read("memory-drafts.json"), approved, (sha, path) =>
    git(repo, "show", sha + ":" + path)
  )
  const entry = (pr, id) =>
    pr === null ? null : { id, synopsis: draftText(drafts.get(pr).memory) }
  const preview = plan(
    repo,
    (c) => {
      const t = trace.find((r) => r.issue === c.issue)
      return {
        none: null,
        lore: entry(t.selected, t.memoryId),
        ideal: entry(t.ideal, t.idealId),
      }
    },
    study.cases
  )
  assert.equal(jobs.length, preview.length)
  for (const [i, job] of preview.entries()) {
    assert.equal(job.id, jobs[i].id)
    assert.equal(job.memoryId, jobs[i].memoryId)
    if (job.condition === "none") assert.deepEqual(job.body, jobs[i].body)
  }
  const bytes = (j) => Buffer.byteLength(j.body.input + j.body.instructions)
  console.error(
    JSON.stringify({
      drafts: drafts.size,
      citations: [...drafts.values()].reduce((n, d) => n + d.links.length, 0),
      assignments: preview.length,
      largestPromptBytes: Math.max(...preview.map(bytes)),
      unchangedBaselines: preview.filter((job) => job.condition === "none").length,
    })
  )
  console.log(review(drafts))
}
