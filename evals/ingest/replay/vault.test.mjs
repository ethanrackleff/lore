import { describe, expect, it } from "vitest"
import { cases } from "./click.mjs"
import { connectorService } from "./notion-rows.mjs"
import { decisions, readVault, selectHistory, terms, verifyVault } from "./vault.mjs"

const projectId = "a".repeat(32)
const rows = decisions.map((d, i) => ({
  id: String(i).repeat(32),
  projectIds: [projectId],
  status: "accepted",
  source: "manual",
  kind: "decision",
  scope: null,
  synopsis: d.synopsis,
  title: d.title,
  decidedAt: d.date,
  keywords: "pallets/click#" + d.pr + " " + d.sha,
}))
function snapshot() {
  const hits = { "": structuredClone(rows) }
  for (const c of cases) for (const term of terms(c.problem)) hits[term] = []
  return { projectId, hits }
}

describe("Click vault replay", () => {
  it("materializes connector rows and drops pages from other projects", async () => {
    const project = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
    const service = connectorService("ds", (request) => {
      if (request.filter.filters.some((f) => f.operator === "or")) return []
      return [...rows, { ...rows[0], projectIds: ["b".repeat(32)] }].map((r) => ({
        url: "https://app.notion.com/p/" + r.id,
        Project: JSON.stringify(
          r.projectIds.map((id) => "https://app.notion.com/p/" + id)
        ),
        Status: r.status,
        Source: r.source,
        Kind: r.kind,
        Keywords: r.keywords,
        Title: r.title,
        Synopsis: r.synopsis,
        "date:Decided At:start": r.decidedAt,
      }))
    })
    const data = await readVault(service, project)
    expect(verifyVault(data).size).toBe(decisions.length)
    expect(data.hits[""][0].synopsis).toBe(rows[0].synopsis)
  })

  it("keeps a true miss separate from the ideal note and excludes future hits before fusion", () => {
    const c = cases[0]
    const data = snapshot()
    const inventory = verifyVault(data)
    const eligible = new Map(
      [...inventory].filter(([, d]) => d.date < c.opened).map(([id, d]) => [id, d.pr])
    )
    data.hits[terms(c.problem)[0]] = [rows[1]]
    const miss = selectHistory(c, data.hits, eligible)
    expect(miss.notes.lore).toBeNull()
    expect(miss.notes.ideal.id).toBe(rows[0].id)
    data.hits[terms(c.problem)[1]] = [rows[3]]
    expect(selectHistory(c, data.hits, eligible).notes.lore).toEqual(rows[3])
  })

  it("uses only public, approved, exact-project rows, even from an offline capture", () => {
    for (const change of [
      { status: "proposed" },
      { projectIds: [] },
      { projectIds: [projectId, "other"] },
      { kind: "note" },
      { synopsis: "Private text" },
      { keywords: "unapproved" },
      { scope: { kind: "user" } },
      { decidedAt: "2030-01-01" },
    ]) {
      const data = snapshot()
      Object.assign(data.hits[""][0], change)
      expect(() => verifyVault(data)).toThrow()
    }
    const data = snapshot()
    data.hits[""].pop()
    expect(() => verifyVault(data)).toThrow("Incomplete")
  })

  it("rejects missing, altered, partial and failed query responses", async () => {
    const data = snapshot()
    const term = terms(cases[0].problem)[0]
    delete data.hits[term]
    expect(() => verifyVault(data)).toThrow("Missing search response")
    data.hits[term] = [{ ...rows[0], synopsis: "tampered" }]
    expect(() => verifyVault(data)).toThrow("disagree")
    await expect(
      readVault(
        { searchWithMeta: async () => ({ memories: [], capped: true }) },
        projectId
      )
    ).rejects.toThrow("Incomplete")
    await expect(
      readVault(
        connectorService("ds", () => {
          throw Error("denied")
        }),
        projectId
      )
    ).rejects.toThrow("denied")
  })

  it("sends scoped contains queries through Lore without reading page bodies", async () => {
    const calls = []
    const service = connectorService("ds", (request) => {
      calls.push(request)
      return []
    })
    await readVault(service, projectId)
    expect(calls.length).toBeGreaterThan(3)
    expect(calls[0].filter.filters.map((f) => f.property)).toEqual([
      "Project",
      "Source",
      "Kind",
      "Status",
      "Keywords",
    ])
    expect(calls[0].filter.filters[0].value.value).toBe(
      "https://app.notion.com/p/" + projectId
    )
    expect(
      calls[1].filter.filters
        .find((f) => f.operator === "or")
        .filters.map((f) => f.property)
    ).toEqual(["Title", "Keywords", "Synopsis"])
    expect(calls[1].data_source_url).toBe("collection://ds")
  })
})
