import { afterEach, describe, expect, it, vi } from "vitest"
import { initServices, type LoreServices } from "../../../services.js"
import { openVault } from "./vault.js"

vi.mock("../../../services.js", () => ({ initServices: vi.fn() }))

const project = { name: "Sandbox", id: "p", status: "active" }
const row = (id: string, projectIds = ["p"], status = "accepted") => ({
  id,
  title: "test",
  projectIds,
  status,
  synopsis: "synopsis",
  keywords: "  ghpr:v1:123:4  another\tword ",
  content: "",
})

function setup() {
  const services = {
    projects: {
      resolveByName: vi.fn().mockResolvedValue({ kind: "resolved", project }),
      clearNameCache: vi.fn(),
    },
    context: { project: { id: "other" } },
    config: { vault: { pageId: "v" }, memory: { synopsisMaxChars: 187 } },
    memories: {
      list: vi.fn().mockResolvedValue({ items: [], capped: false }),
      getPropertiesById: vi.fn(),
      create: vi.fn(),
      touchOnRead: vi.fn(),
      update: vi.fn(),
    },
    client: {
      pages: {
        retrieveMarkdown: vi.fn().mockResolvedValue({
          markdown: "stored body",
          truncated: false,
          unknown_block_ids: [],
        }),
        update: vi.fn(),
        updateMarkdown: vi.fn(),
      },
    },
  }
  vi.mocked(initServices).mockResolvedValue(services as unknown as LoreServices)
  return services
}

afterEach(() => vi.resetAllMocks())

describe("project inventory", () => {
  it("recognizes escaped source tokens in both inventory and page reads", async () => {
    const { memories, client } = setup()
    const record = {
      ...row("a"),
      keywords: "ghpr\\:v1\\:123:4 other\\:value",
      source: "manual",
      kind: "note",
    }
    memories.list.mockResolvedValueOnce({ items: [record] })
    memories.getPropertiesById.mockResolvedValue(record)
    client.pages.retrieveMarkdown.mockResolvedValue({
      id: "a",
      markdown: "Source key: ghpr\\:v1\\:123:4",
      truncated: false,
      unknown_block_ids: [],
    })
    const vault = await openVault("Sandbox")
    const expected = {
      keywords: ["ghpr:v1:123:4", "other\\:value"],
      content: "Source key: ghpr:v1:123:4",
    }
    expect(await vault.inventory()).toMatchObject([expected])
    expect(await vault.read("a")).toMatchObject(expected)
  })

  it("resolves the explicit active project and inspects each visible body once across all passes without touching pages", async () => {
    const { memories, client, projects } = setup()
    memories.list
      .mockResolvedValueOnce({
        items: [row("a"), row("other", ["unrelated"])],
        nextCursor: "next",
      })
      .mockResolvedValueOnce({ items: [row("a"), row("shared", ["p", "q"])] })
      .mockResolvedValueOnce({ items: [row("b", ["p"], "proposed")] })
      .mockResolvedValueOnce({ items: [row("c", [], "rejected")] })
    const vault = await openVault("Sandbox")
    expect(initServices).toHaveBeenCalledWith(undefined, { driftCheck: false })
    expect(projects.resolveByName).toHaveBeenCalledWith("Sandbox", {
      includeArchived: undefined,
    })
    expect(vault).toMatchObject({ projectId: "p", vaultId: "v", synopsisMax: 187 })
    const notes = await vault.inventory()
    expect(notes.map((n) => [n.id, n.status])).toEqual([
      ["a", "accepted"],
      ["shared", "accepted"],
      ["b", "proposed"],
      ["c", "rejected"],
    ])
    expect(notes[0]).toMatchObject({
      keywords: ["ghpr:v1:123:4", "another", "word"],
      content: "stored body",
    })
    for (const [options] of memories.list.mock.calls) {
      expect(options).toMatchObject({
        projectId: "p",
        recallPolicy: "all",
        includeContent: false,
        includeUnscoped: true,
      })
    }
    expect(memories.list.mock.calls.map(([o]) => [o.status, o.startCursor])).toEqual([
      [undefined, undefined],
      [undefined, "next"],
      ["proposed", undefined],
      ["rejected", undefined],
    ])
    expect(client.pages.retrieveMarkdown.mock.calls.map(([o]) => o.page_id)).toEqual([
      "a",
      "shared",
      "b",
      "c",
    ])
    for (const write of [
      memories.create,
      memories.touchOnRead,
      memories.update,
      client.pages.update,
      client.pages.updateMarkdown,
    ]) {
      expect(write).not.toHaveBeenCalled()
    }
  })

  it.each([
    [{ kind: "missing" }, "project_unresolved"],
    [{ kind: "archived", project }, "project_archived"],
    [
      { kind: "resolved", project: { ...project, name: "sandbox" } },
      "project_unresolved",
    ],
    [
      { kind: "resolved", project: { ...project, status: "archived" } },
      "project_unresolved",
    ],
  ] as const)(
    "never uses cwd when the project is not exact and active (%j)",
    async (result, reason) => {
      const { projects, memories } = setup()
      projects.resolveByName.mockResolvedValue(result)
      await expect(openVault("Sandbox")).rejects.toMatchObject({ reason })
      expect(memories.list).not.toHaveBeenCalled()
    }
  )

  it("blocks ambiguous names and revalidates project identity under the writer lock", async () => {
    const { projects } = setup()
    projects.resolveByName.mockRejectedValueOnce(
      new Error("Multiple active projects named X (secret response)")
    )
    await expect(openVault("Sandbox")).rejects.toMatchObject({
      message: "project_ambiguous",
    })
    const vault = await openVault("Sandbox")
    projects.resolveByName.mockResolvedValue({
      kind: "resolved",
      project: { ...project, id: "replacement" },
    })
    await expect(vault.verifyProject()).rejects.toMatchObject({
      reason: "project_changed",
    })
    expect(projects.clearNameCache).toHaveBeenCalledOnce()
  })

  it("bounds the scan before fetching excess bodies and tolerates exactly 200 distinct records", async () => {
    const { memories, client } = setup()
    const vault = await openVault("Sandbox")
    const first = Array.from({ length: 100 }, (_, i) => row("a" + i))
    const second = Array.from({ length: 100 }, (_, i) => row("b" + i))
    const pages = () =>
      memories.list
        .mockResolvedValueOnce({ items: first, nextCursor: "n" })
        .mockResolvedValueOnce({ items: second })
    pages().mockResolvedValueOnce({ items: [row("extra")] })
    await expect(vault.inventory()).rejects.toMatchObject({
      outcome: "incomplete",
      reason: "inventory_limit",
    })
    expect(client.pages.retrieveMarkdown).not.toHaveBeenCalled()
    pages()
    expect(await vault.inventory()).toHaveLength(200)
  })

  it.each(["capped", "cycle", "truncated", "unknown", "failure", "mismatched"])(
    "blocks incomplete reads (%s)",
    async (fault) => {
      const { memories, client } = setup()
      memories.list.mockResolvedValue({
        items: [row("a")],
        capped: fault === "capped",
        nextCursor: fault === "cycle" ? "same" : undefined,
      })
      client.pages.retrieveMarkdown.mockResolvedValue({
        id: fault === "mismatched" ? "different" : "a",
        markdown: "body",
        truncated: fault === "truncated",
        unknown_block_ids: fault === "unknown" ? ["unknown"] : [],
      })
      if (fault === "failure")
        client.pages.retrieveMarkdown.mockRejectedValue(new Error("private response"))
      const vault = await openVault("Sandbox")
      await expect(vault.inventory()).rejects.toMatchObject({
        outcome: "incomplete",
        message: "inventory_incomplete",
      })
      expect(memories.create).not.toHaveBeenCalled()
    }
  )
})
