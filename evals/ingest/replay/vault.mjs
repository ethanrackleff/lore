import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import {
  mergePlannedSearchResults,
  planSearchQueries,
} from "../../../src/core/search-plan.js"
import { cases, git, plan } from "./click.mjs"

export const decisions = JSON.parse(
  readFileSync(new URL("decisions.json", import.meta.url), "utf8")
)

export function terms(problem) {
  const facets = planSearchQueries(problem).variants.find((v) => v.kind === "facets")
  const tokens = (facets?.query ?? problem).toLowerCase().split(/\s+/)
  return [...new Set(tokens.filter((s) => s.length >= 4 && s !== "click"))].slice(0, 8)
}

export async function readVault(service, projectId, tasks = cases, approved = decisions) {
  const hits = {}
  const sources = new Set(approved.map((d) => "pallets/click#" + d.pr + " " + d.sha))
  const queries = new Set(["", ...tasks.flatMap((c) => terms(c.problem))])
  for (const query of queries) {
    const { memories, capped } = await service.searchWithMeta({
      query,
      projectId,
      mode: "contains",
      kind: "decision",
      status: "accepted",
      source: "manual",
      includeContent: false,
      limit: 100,
    })
    assert.equal(capped, false, "Incomplete search")
    hits[query] = memories
      .filter(
        (m) =>
          m.projectIds.length === 1 &&
          m.projectIds[0] === projectId &&
          sources.has(m.keywords)
      )
      .map(
        ({
          id,
          projectIds,
          title,
          keywords,
          synopsis,
          decidedAt,
          status,
          kind,
          source,
          scope,
        }) => ({
          id,
          projectIds,
          title,
          keywords,
          synopsis,
          decidedAt,
          status,
          kind,
          source,
          scope,
        })
      )
  }
  return { projectId, hits, capturedAt: new Date().toISOString() }
}

export function verifyVault({ projectId, hits }, tasks = cases, approved = decisions) {
  assert.match(projectId, /^[a-f0-9-]{32,36}$/i)
  const inventory = new Map()
  for (const m of hits[""]) {
    assert.match(m.id, /^[a-f0-9-]{32,36}$/i)
    assert.deepEqual(m.projectIds, [projectId])
    assert.equal(m.status, "accepted")
    assert.equal(m.kind, "decision")
    assert.equal(m.source, "manual")
    assert.equal(m.scope, null)
    const ref = approved.find((d) => m.keywords === "pallets/click#" + d.pr + " " + d.sha)
    assert(
      ref && ref.title === m.title && ref.synopsis === m.synopsis,
      "Unapproved or altered decision"
    )
    assert.equal(
      Math.floor(Date.parse(m.decidedAt) / 60000),
      Math.floor(Date.parse(ref.date) / 60000)
    )
    assert(!inventory.has(m.id), "Duplicate page")
    inventory.set(m.id, ref)
  }
  assert.equal(
    new Set(inventory.values()).size,
    approved.length,
    "Incomplete approved inventory"
  )
  assert.equal(inventory.size, approved.length)
  for (const query of new Set(tasks.flatMap((c) => terms(c.problem)))) {
    assert(Array.isArray(hits[query]), "Missing search response")
    assert.equal(new Set(hits[query].map((m) => m.id)).size, hits[query].length)
    for (const m of hits[query]) {
      assert.deepEqual(
        m,
        hits[""].find((row) => row.id === m.id),
        "Search and inventory disagree"
      )
      assert(
        [m.title, m.synopsis, m.keywords].some((s) => s.toLowerCase().includes(query))
      )
    }
  }
  return inventory
}

export function selectHistory(c, hits, eligible) {
  const queries = terms(c.problem)
  const lists = queries.map((q) => hits[q].filter((m) => eligible.has(m.id)))
  const ranked = mergePlannedSearchResults(lists, { getId: (m) => m.id, limit: 100 })
  const lore = ranked.items[0] ?? null
  const ideal =
    c.prior == null ? null : hits[""].find((m) => eligible.get(m.id) === c.prior)
  if (c.prior != null) assert(ideal, "Missing eligible ideal memory")
  return {
    notes: { none: null, lore, ideal },
    trace: {
      issue: c.issue,
      queries,
      eligible: [...eligible.values()],
      ranked: ranked.items.map((m) => eligible.get(m.id)),
      selected: lore ? eligible.get(lore.id) : null,
      ideal: c.prior,
      memoryId: lore?.id ?? null,
      idealId: ideal?.id ?? null,
    },
  }
}

export function vaultPlan(repo, snapshot, tasks = cases, approved = decisions) {
  const inventory = verifyVault(snapshot, tasks, approved)
  for (const key of ["issue", "pr", "fix"])
    assert.equal(new Set(tasks.map((c) => c[key])).size, tasks.length, "Repeated target")
  for (const ref of inventory.values()) {
    const [date, title] = git(repo, "show", "-s", "--format=%cI%n%s", ref.sha)
      .trim()
      .split("\n")
    assert.equal(Date.parse(date), Date.parse(ref.date))
    assert(
      title.includes("(#" + ref.pr + ")") ||
        title.startsWith("Merge pull request #" + ref.pr + " ")
    )
    assert(!tasks.some((c) => c.pr === ref.pr || c.fix === ref.sha))
  }
  const trace = []
  const jobs = plan(
    repo,
    (c) => {
      const eligible = new Map()
      const ancestors = new Set(git(repo, "rev-list", c.base).trim().split("\n"))
      for (const [id, ref] of inventory) {
        if (Date.parse(ref.date) >= Date.parse(c.opened)) continue
        if (!ancestors.has(ref.sha)) continue
        if (ref.pr === c.prior) {
          assert.equal(c.memory, ref.sha)
          assert.equal(Date.parse(c.priorMerged), Date.parse(ref.date))
        }
        eligible.set(id, ref.pr)
      }
      const result = selectHistory(c, snapshot.hits, eligible)
      trace.push(result.trace)
      return result.notes
    },
    tasks
  )
  if (snapshot.trace) assert.deepEqual(trace, snapshot.trace, "Frozen ranking changed")
  return { jobs, trace }
}
