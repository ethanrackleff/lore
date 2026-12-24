import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { Client } from "@notionhq/client"
import { afterEach, expect, it, vi } from "vitest"
import { makeIngestCommand } from "../src/cli/commands/ingest.js"
import { inboxCommand } from "../src/cli/commands/inbox.js"
import { searchCommand, type SearchJsonOutput } from "../src/cli/commands/search.js"
import { trapProcessExit } from "../src/cli/test-helpers.js"
import { MemoryService } from "../src/core/memory.js"
import type { Report } from "../src/core/ingest/types.js"
import { loadFixture } from "../src/ingest/fixture.js"
import { initServices, type LoreServices } from "../src/services.js"

vi.mock("../src/services.js", () => ({ initServices: vi.fn() }))

const id = "00000000-0000-4000-8000-000000000042"
const project = { id: "fixture-project", name: "Sandbox", status: "active" }
const db = { databaseId: "fixture-database", dataSourceId: "fixture-data-source" }

type Property = {
  select?: { name: string }
  relation?: { id: string }[]
  title?: { text: { content: string } }[]
  rich_text?: { text: { content: string } }[]
}
type Properties = Record<string, Property>
type Filter =
  | { and: Filter[] }
  | { or: Filter[] }
  | {
      property: string
      select?: { equals?: string; does_not_equal?: string }
      relation?: { contains?: string; is_empty?: boolean }
      title?: { contains: string }
      rich_text?: { contains?: string; does_not_contain?: string }
    }

function matches(row: Properties, filter: Filter): boolean {
  if ("and" in filter) return filter.and.every((f) => matches(row, f))
  if ("or" in filter) return filter.or.some((f) => matches(row, f))
  const value = row[filter.property]
  if (filter.select)
    return filter.select.equals !== undefined
      ? value?.select?.name === filter.select.equals
      : value?.select?.name !== filter.select.does_not_equal
  if (filter.relation)
    return filter.relation.is_empty
      ? !value?.relation?.length
      : !!value?.relation?.some((r) => r.id === filter.relation?.contains)
  const text = (value?.title ?? value?.rich_text ?? [])
    .map((t) => t.text.content)
    .join("")
    .toLowerCase()
  const contains = filter.title?.contains ?? filter.rich_text?.contains
  if (contains !== undefined) return text.includes(contains.toLowerCase())
  if (filter.rich_text?.does_not_contain !== undefined)
    return !text.includes(filter.rich_text.does_not_contain.toLowerCase())
  throw new Error("Unmodeled Notion filter")
}

function fakeNotion() {
  let row: Properties | undefined
  let markdown = ""
  function page() {
    if (!row) throw new Error("Missing test page")
    const properties = Object.fromEntries(
      Object.entries(row).map(([key, value]) => {
        const type = Object.keys(value)[0]
        const rich = value.title ?? value.rich_text
        return [
          key,
          {
            type,
            ...value,
            ...(rich
              ? { [type]: rich.map((t) => ({ plain_text: t.text.content })) }
              : {}),
          },
        ]
      })
    )
    return {
      object: "page",
      id,
      properties,
      parent: { type: "data_source_id", data_source_id: db.dataSourceId },
      created_time: "2026-02-01T00:00:00Z",
      last_edited_time: "2026-02-01T00:00:00Z",
      archived: false,
    }
  }
  const pages = {
    create: vi.fn(async ({ properties }: { properties: Properties }) => {
      row = properties
      return page()
    }),
    retrieve: async () => page(),
    update: vi.fn(async ({ properties }: { properties: Properties }) => {
      row = { ...row, ...properties }
      return page()
    }),
    retrieveMarkdown: async () => ({
      id,
      markdown,
      truncated: false,
      unknown_block_ids: [],
    }),
    updateMarkdown: vi.fn(
      async (
        input:
          | { insert_content: { content: string } }
          | { replace_content: { new_str: string } }
      ) => {
        markdown =
          "insert_content" in input
            ? input.insert_content.content
            : input.replace_content.new_str
      }
    ),
  }
  const dataSources = {
    query: async ({ filter }: { filter: Filter }) => ({
      results: row && matches(row, filter) ? [page()] : [],
      has_more: false,
      next_cursor: null,
    }),
  }
  const client = { pages, dataSources } as unknown as Client
  const memories = new MemoryService(client, db)
  vi.mocked(initServices).mockResolvedValue({
    client,
    memories,
    config: { vault: { pageId: "fixture-vault" } },
    projects: {
      findByName: async (name: string) => (name === project.name ? project : null),
      clearNameCache: vi.fn(),
    },
  } as unknown as LoreServices)
  return { memories, pages }
}

let home: string
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  if (home) rmSync(home, { recursive: true, force: true })
})

async function sandbox(fixture = "cap") {
  home = mkdtempSync(join(tmpdir(), "lore-ingest-test-"))
  vi.stubEnv("HOME", home)
  const { snapshot } = await loadFixture("tests/fixtures/ingest/" + fixture + ".json")
  vi.stubEnv("GITHUB_TOKEN", undefined)
  const { repo, pr, repoId, paths, mergedAt, mergeSha, url } = snapshot.source
  const github = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async (target, options) => {
      const path = new URL(String(target))
      if (path.origin !== "https://api.github.com" || options?.method !== "GET")
        throw Error("unexpected request")
      const route = path.pathname.slice(("/repos/" + repo).length)
      if (!route)
        return Response.json({
          id: repoId,
          full_name: repo,
          private: false,
          visibility: "public",
        })
      if (route === "/pulls/" + pr)
        return Response.json({
          id: pr,
          number: pr,
          html_url: url,
          title: snapshot.title,
          body: snapshot.evidence[0].text,
          base: { repo: { id: repoId } },
          created_at: snapshot.evidence[0].at,
          updated_at: mergedAt,
          merged_at: mergedAt,
          merge_commit_sha: mergeSha,
          changed_files: paths.length,
          comments: 0,
          review_comments: 0,
        })
      if (route.endsWith("/files"))
        return Response.json(paths.map((filename) => ({ filename, status: "modified" })))
      if (route.endsWith("/comments") || route.endsWith("/reviews"))
        return Response.json([])
      throw Error("unexpected endpoint")
    })
  const vault = fakeNotion()
  const log = vi.spyOn(console, "log").mockImplementation(() => {})
  const error = vi.spyOn(console, "error").mockImplementation(() => {})
  const { exitCodes } = trapProcessExit()
  async function run(write = true): Promise<Report> {
    log.mockClear()
    const { repo, pr } = snapshot.source
    const args = [
      "github",
      "--repo",
      repo,
      "--pr",
      String(pr),
      "--project",
      project.name,
      "--json",
    ]
    if (write) args.push("--write-candidates")
    await makeIngestCommand().parseAsync(args, { from: "user" })
    expect(log).toHaveBeenCalledTimes(1)
    return JSON.parse(log.mock.calls[0][0])
  }
  async function inbox(...args: string[]) {
    log.mockClear()
    await inboxCommand.parseAsync(args, { from: "user" })
    return log.mock.calls.flat().join("\n")
  }
  async function visibleIds() {
    log.mockClear()
    await searchCommand.parseAsync(
      ["", "--project", project.name, "--limit", "100", "--json"],
      { from: "user" }
    )
    expect(log).toHaveBeenCalledOnce()
    const result: SearchJsonOutput = JSON.parse(log.mock.calls[0][0])
    expect(result).toMatchObject({ query: "", projectId: project.id, capped: false })
    return result.results.map((memory) => memory.id)
  }
  return { ...vault, run, inbox, visibleIds, error, exitCodes, snapshot, github }
}

it.each(["approve", "reject"] as const)(
  "ingests, reviews (%s), recalls and suppresses replays through the CLI",
  async (verdict) => {
    vi.stubEnv("LORE_USE_RUNTOOL_SEARCH", "1")
    const {
      memories,
      pages,
      run,
      inbox,
      visibleIds,
      error,
      exitCodes,
      snapshot,
      github,
    } = await sandbox()
    const preview = await run(false)
    expect(preview).toMatchObject({ outcome: "preview", inventory: "checked" })
    expect(pages.create).not.toHaveBeenCalled()
    expect(github).toHaveBeenCalledTimes(7)
    const created = await run()
    expect(github).toHaveBeenCalledTimes(14)
    expect(created).toMatchObject({
      outcome: "created",
      memoryId: id,
      candidate: preview.candidate,
    })
    expect(pages.create.mock.calls[0][0].properties).toMatchObject({
      Status: { select: { name: "proposed" } },
      Source: { select: { name: "manual" } },
      Kind: { select: { name: "note" } },
      Project: { relation: [{ id: project.id }] },
    })
    const query = {
      projectId: project.id,
      query: "warning",
      mode: "contains" as const,
      includeContent: true,
    }
    expect(await inbox("list", "--project", project.name)).toContain(id)
    expect(await visibleIds()).toEqual([])
    expect(await memories.search(query)).toEqual([])
    expect((await memories.list({ projectId: project.id })).items).toEqual([])
    expect(await run()).toMatchObject({ outcome: "duplicate", matches: [{ id }] })
    expect(pages.update).not.toHaveBeenCalled()
    const status = verdict === "approve" ? "accepted" : "rejected"
    expect(
      await inbox(
        verdict,
        id,
        "--reviewer",
        "Fixture Reviewer",
        "--reason",
        "Checked the constraint"
      )
    ).toContain(status)
    expect(await inbox("list", "--project", project.name)).not.toContain(id)
    const recalled = await memories.search(query)
    const listed = await memories.list({ projectId: project.id })
    const visible = verdict === "approve" ? [id] : []
    expect(await visibleIds()).toEqual(visible)
    expect(recalled.map((m) => m.id)).toEqual(visible)
    expect(listed.items.map((m) => m.id)).toEqual(visible)
    if (verdict === "approve") {
      expect(recalled[0].content).toContain(snapshot.source.url)
      expect(recalled[0].content).toContain(preview.candidate!.reason)
      expect(recalled[0].content).toContain("Checked the constraint")
    }
    expect(await run()).toMatchObject({ outcome: "duplicate", matches: [{ id }] })
    snapshot.evidence[0].text = "Routine cleanup."
    expect(await run()).toMatchObject({
      outcome: "needs_review",
      reasons: ["changed_revision"],
      matches: [{ id }],
    })
    expect((await memories.getPropertiesById(id)).status).toBe(status)
    expect(pages.create).toHaveBeenCalledTimes(1)
    expect(pages.update).toHaveBeenCalledTimes(1)
    expect(pages.updateMarkdown).toHaveBeenCalledTimes(2)
    expect(error).not.toHaveBeenCalled()
    expect(exitCodes).toEqual([])
  }
)

it("verifies a proposal after Notion formats the stored Markdown", async () => {
  const { run, pages, snapshot, inbox, memories } = await sandbox("hidden-input")
  snapshot.source.paths.push("docs/ci.md")
  const read = pages.retrieveMarkdown
  vi.spyOn(pages, "retrieveMarkdown").mockImplementation(async () => {
    const body = await read()
    return {
      ...body,
      markdown: body.markdown
        .replace(/^\*\*(\w+)\*\*/gm, "<b>$1</b>")
        .replace("docs/ci.md", "docs/[ci.md](http://ci.md)")
        .replace("ghpr:v1:", "ghpr\\:v1\\:"),
    }
  })
  const result = await run()
  expect(result.candidate).toMatchObject({
    when: "A hidden prompt fails validation.",
    preserve: "Users can retry without exposing input.",
    example: "Rejecting sample123 prints an error without sample123, then asks again.",
  })
  expect(result.candidate?.appliesTo).toContain("docs/ci.md")
  expect(result).toMatchObject({ outcome: "created", memoryId: id })
  expect(await run(false)).toMatchObject({ outcome: "duplicate", matches: [{ id }] })
  const query = { query: "retry", projectId: project.id, mode: "contains" as const }
  expect(await memories.search(query)).toEqual([])
  expect(await inbox("list", "--project", project.name)).toContain(result.candidate!.when)
  await inbox("approve", id, "--reviewer", "Test", "--reason", "Verified the retry")
  const [recalled] = await memories.search({ ...query, includeContent: true })
  expect(recalled.synopsis).toContain(result.candidate!.preserve)
  expect(recalled.content).toContain(result.candidate!.example)
  expect(recalled.content).toContain(result.candidate!.reason)
  expect(await run()).toMatchObject({ outcome: "duplicate", matches: [{ id }] })
  expect(pages.create).toHaveBeenCalledOnce()
})

it("keeps uncertain writes blocked until the original lesson and links are verified", async () => {
  const { run, pages, snapshot } = await sandbox()
  snapshot.source.paths.push("docs/ci.md")
  const read = pages.retrieveMarkdown
  const stored = vi.spyOn(pages, "retrieveMarkdown")
  stored.mockRejectedValueOnce(new Error("read interrupted"))
  expect(await run()).toMatchObject({ outcome: "write_unknown", memoryId: id })
  const body = await read()
  const formatted = body.markdown
    .replace("**Choice**", "<b>Choice</b>")
    .replace("docs/ci.md", "docs/[ci.md](http://ci.md)")
    .replace("ghpr:v1:", "ghpr\\:v1\\:")
  for (const markdown of [
    formatted.replace("http://ci.md", "http://elsewhere.example"),
    formatted.replace("http://ci.md", "http://ci.md/extra"),
    formatted.replace("“We kept", "“We removed"),
    formatted.replace(snapshot.source.url, snapshot.source.url + "0"),
    formatted + "\n---\n## Reviewed (2026-01-01)\nextra",
  ]) {
    expect(markdown).not.toBe(formatted)
    stored.mockResolvedValue({ ...body, markdown })
    expect(await run()).toMatchObject({ outcome: "write_unknown", memoryId: id })
  }
  stored.mockResolvedValue({ ...body, markdown: formatted })
  expect(await run()).toMatchObject({ outcome: "duplicate", matches: [{ id }] })
  expect(pages.create).toHaveBeenCalledOnce()
  expect(pages.updateMarkdown).toHaveBeenCalledOnce()
})

it("holds a properties-only page after an interrupted body write, including on a fresh invocation", async () => {
  const { run, pages, error, exitCodes } = await sandbox()
  pages.updateMarkdown.mockRejectedValueOnce(new Error("PRIVATE"))
  for (let n = 0; n < 2; n++) {
    const report = await run()
    expect(report).toMatchObject({ outcome: "write_unknown", memoryId: id })
    expect(JSON.stringify(report)).not.toContain("PRIVATE")
  }
  expect(pages.create).toHaveBeenCalledTimes(1)
  expect(pages.updateMarkdown).toHaveBeenCalledTimes(1)
  expect(pages.update).not.toHaveBeenCalled()
  expect(error.mock.calls.flat().join(" ")).not.toContain("PRIVATE")
  expect(exitCodes).toEqual([1, 1])
})
