import { execFileSync } from "node:child_process"
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { classify } from "../../../core/ingest/planner.js"
import { emptyReport, type Note, type Report } from "../../../core/ingest/types.js"
import { MemoryCreatePartialFailureError } from "../../../core/memory.js"
import type { CreateMemoryInput } from "../../../types.js"
import type { IngestVault } from "./vault.js"
import { reconcilePending, writeProposal } from "./writer.js"

const url = "https://github.com/fictional/widget/pull/7"
const plan: Report = {
  ...emptyReport(true),
  inventory: "checked",
  source: {
    repoId: "54",
    repo: "fictional/widget",
    pr: 7,
    url,
    mergeSha: "a".repeat(40),
    contentHash: "b".repeat(64),
    mergedAt: "2026-01-02T00:00:00Z",
    observedAt: "2026-02-02T00:00:00Z",
    paths: ["src/a.ts"],
  },
  engine: { name: "rules", model: null, revision: "r1" },
  candidate: {
    key: "ghpr:v1:54:7",
    title: "Keep warnings",
    choice: "Keep the limit warning",
    reason: "Filtering can hide subsequent matches",
    appliesTo: ["src/a.ts"],
    citations: [
      {
        evidenceId: "pr:123",
        excerpt:
          "We kept the limit warning because filtering can hide subsequent matches.",
        url,
      },
    ],
  },
}

let home: string
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "lore-writer-"))
  vi.stubEnv("HOME", home)
  vi.stubEnv("LORE_HOOK_STATE_DIR", process.cwd())
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  rmSync(home, { recursive: true, force: true })
})

function markers() {
  return readdirSync(home, { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".pending.json"))
    .map((name) => join(home, name))
}

function git(...args: string[]) {
  return execFileSync("git", args, { cwd: home, encoding: "utf8" })
}

function setup() {
  const rows: Note[] = []
  const vault = {
    projectId: "p",
    vaultId: "v",
    synopsisMax: 10,
    verifyProject: vi.fn().mockResolvedValue(undefined),
    inventory: vi.fn(async () => [...rows]),
    create: vi.fn(async (input: CreateMemoryInput) => {
      expect(markers()).toHaveLength(1)
      rows.push({
        id: "page",
        title: input.title,
        content: input.content,
        url: "https://notion.so/page",
        keywords: input.keywords!.split(" "),
        projectIds: input.projectIds!,
        synopsis: input.synopsis!,
        status: input.status!,
      })
      return "page"
    }),
    read: vi.fn(async () => ({
      ...rows[0],
      kind: "note" as const,
      source: "manual" as const,
    })),
    visible: vi.fn(async () => true),
  } satisfies IngestVault
  const run = (report: Report = plan) =>
    writeProposal(vault, report, (notes) => classify(report, notes, vault.projectId))
  return { vault, rows, run }
}

describe("guarded proposal creation", () => {
  it("serializes concurrent local requests, verifies the page then suppresses replays", async () => {
    const { vault, run } = setup()
    const results = await Promise.all([run(), run()])
    expect(results.map((r) => r.outcome).sort()).toEqual(["created", "duplicate"])
    expect(results.find((r) => r.outcome === "created")).toMatchObject({
      memoryId: "page",
      memoryUrl: "https://notion.so/page",
    })
    expect(vault.create).toHaveBeenCalledOnce()
    expect(vault.create).toHaveBeenCalledWith({
      title: plan.candidate!.title,
      content: expect.stringContaining(plan.candidate!.citations[0].excerpt),
      source: "manual",
      kind: "note",
      status: "proposed",
      projectIds: ["p"],
      tags: [],
      synopsis: "Keep the l",
      keywords: "ghpr:v1:54:7 sha256:" + "b".repeat(64),
      preserveOnBodyFailure: true,
    })
    expect(vault.read).toHaveBeenCalledWith("page")
    expect(vault.visible).toHaveBeenCalledWith("page")
    expect(markers()).toEqual([])
  })

  it("does not write for previews, held plans, stale projects or a legacy match appearing under lock", async () => {
    const { vault, run, rows } = setup()
    for (const report of [
      { ...plan, mode: "dry_run" as const },
      ...(["skipped", "duplicate", "needs_review", "incomplete", "error"] as const).map(
        (outcome) => ({ ...plan, outcome })
      ),
    ]) {
      expect(await run(report)).toBe(report)
    }
    expect(vault.inventory).not.toHaveBeenCalled()
    expect(readdirSync(home)).toEqual([])
    vault.verifyProject.mockRejectedValueOnce(new Error("changed"))
    await expect(run()).rejects.toThrow("changed")
    rows.push({
      id: "old",
      url: "https://notion.so/old",
      title: "legacy",
      synopsis: "",
      keywords: [],
      projectIds: ["p"],
      status: "accepted",
      content: url,
    })
    expect(await run()).toMatchObject({
      outcome: "needs_review",
      reasons: ["legacy_link"],
    })
    expect(vault.create).not.toHaveBeenCalled()
    expect(markers()).toEqual([])
  })

  it("retains a private marker for a lost response, never retries, and fails closed on damaged state", async () => {
    const { vault, run } = setup()
    vault.create.mockRejectedValueOnce(new Error("private bearer and request"))
    expect(await run()).toMatchObject({ outcome: "write_unknown", memoryId: null })
    const [marker] = markers()
    const state = readFileSync(marker, "utf8")
    expect(state).toContain(plan.candidate!.key)
    expect(state).not.toContain(plan.candidate!.choice)
    expect(state).not.toContain("private")
    expect(await reconcilePending(vault, { ...plan, candidate: null })).toMatchObject({
      outcome: "write_unknown",
      reasons: ["pending_write"],
    })
    writeFileSync(marker, "{")
    expect(await run()).toMatchObject({ outcome: "write_unknown" })
    expect(vault.create).toHaveBeenCalledOnce()
    expect(markers()).toEqual([marker])
  })

  it("recovers an older body-only marker without rewriting the original page", async () => {
    const { vault, run } = setup()
    vault.visible.mockResolvedValueOnce(false)
    expect(await run()).toMatchObject({ outcome: "write_unknown" })
    const [marker] = markers()
    const pending = JSON.parse(readFileSync(marker, "utf8"))
    expect(pending.synopsisHash).toMatch(/^[a-f0-9]{64}$/)
    delete pending.synopsisHash
    writeFileSync(marker, JSON.stringify(pending))
    expect(await reconcilePending(vault, plan)).toMatchObject({ outcome: "duplicate" })
    expect(markers()).toEqual([])
    expect(vault.create).toHaveBeenCalledOnce()
  })

  it("isolates unresolved writes by project and vault without bypassing changed revisions", async () => {
    const { vault, run } = setup()
    vault.create.mockRejectedValueOnce(new Error("timeout"))
    await run()
    for (const other of [{ projectId: "other" }, { vaultId: "other" }]) {
      expect(await reconcilePending({ ...vault, ...other }, plan)).toBe(plan)
    }
    const changed = { ...plan, source: { ...plan.source!, contentHash: "c".repeat(64) } }
    expect(await reconcilePending(vault, changed)).toMatchObject({
      outcome: "write_unknown",
    })
    expect(vault.create).toHaveBeenCalledOnce()
  })

  it("refuses a checkout as the state location before acquiring a lock or creating a page", async () => {
    const { vault, run } = setup()
    vi.stubEnv("HOME", process.cwd())
    await expect(run()).rejects.toMatchObject({ reason: "unsafe_state_directory" })
    expect(vault.inventory).not.toHaveBeenCalled()
    expect(vault.create).not.toHaveBeenCalled()
  })

  it("keeps recovery state private in a Git-managed home and reconciles a lost response", async () => {
    git("init", "--quiet")
    const checkout = join(home, "dev", "lore")
    git("init", "--quiet", checkout)
    vi.spyOn(process, "cwd").mockReturnValue(realpathSync(checkout))
    const { vault, run } = setup()
    const create = vault.create.getMockImplementation()!
    vault.create.mockImplementationOnce(async (input) => {
      await create(input)
      throw new Error("lost response")
    })
    await expect(run()).resolves.toMatchObject({ outcome: "write_unknown" })
    expect(markers()).toHaveLength(1)
    expect(git("status", "--porcelain", "--untracked-files=all", "--", ".local")).toBe("")
    await expect(reconcilePending(vault, plan)).resolves.toMatchObject({
      outcome: "duplicate",
    })
    expect(markers()).toEqual([])
    expect(vault.create).toHaveBeenCalledOnce()
  })

  it("rejects the home repository itself when invoked from a subdirectory", async () => {
    git("init", "--quiet")
    const cwd = join(home, "work")
    mkdirSync(cwd)
    vi.spyOn(process, "cwd").mockReturnValue(realpathSync(cwd))
    const { vault, run } = setup()
    await expect(run()).rejects.toMatchObject({ reason: "unsafe_state_directory" })
    expect(vault.create).not.toHaveBeenCalled()
  })

  it.each(["tracked", "visible", "nested", "symlink"])(
    "refuses %s storage in a Git-managed home",
    async (fault) => {
      git("init", "--quiet")
      const { vault, run } = setup()
      const root = join(home, ".local/state/lore/ingest")
      if (fault === "symlink") {
        symlinkSync(home, join(home, ".local"), "dir")
      } else {
        mkdirSync(root, { recursive: true })
        if (fault === "nested") mkdirSync(join(root, ".git"))
        if (fault === "tracked") {
          writeFileSync(join(root, "tracked"), "existing")
          git("add", "-f", ".local/state/lore/ingest/tracked")
        }
        if (fault === "visible") writeFileSync(join(root, ".gitignore"), "!*\n")
      }
      await expect(run()).rejects.toMatchObject({ reason: "unsafe_state_directory" })
      expect(vault.create).not.toHaveBeenCalled()
      if (fault === "visible")
        expect(readFileSync(join(root, ".gitignore"), "utf8")).toBe("!*\n")
    }
  )

  it("preserves the exact page ID on interrupted Markdown writes even when the row disappears", async () => {
    const { vault, run } = setup()
    vault.create.mockRejectedValueOnce(
      new MemoryCreatePartialFailureError("private error", {
        pageId: "known-id",
        cleanedUp: false,
        bodyWriteError: new Error("private response"),
      })
    )
    const outcome = await run()
    expect(outcome).toMatchObject({
      outcome: "write_unknown",
      memoryId: "known-id",
      memoryUrl: "https://notion.so/knownid",
    })
    expect(JSON.stringify(outcome)).not.toContain("private")
    expect(await run()).toMatchObject({ outcome: "write_unknown", memoryId: "known-id" })
    expect(vault.create).toHaveBeenCalledOnce()
  })

  it.each([
    "status",
    "project",
    "key",
    "digest",
    "evidence",
    "synopsis",
    "index",
    "read",
  ])(
    "blocks unverifiable %s, then reconciles only the original complete page",
    async (fault) => {
      const { vault, run, rows } = setup()
      const read = vault.read.getMockImplementation()!
      vault.read.mockImplementationOnce(async () => {
        const row = await read()
        if (fault === "read") throw new Error("private body error")
        if (fault === "status") row.status = "accepted"
        if (fault === "project") row.projectIds = ["q"]
        if (fault === "synopsis") row.synopsis = "Altered behavior"
        if (fault === "key") row.keywords = row.keywords.slice(1)
        if (fault === "digest") row.keywords = row.keywords.slice(0, 1)
        if (fault === "evidence")
          row.content = row.content.replace(
            plan.candidate!.citations[0].excerpt,
            "different"
          )
        return row
      })
      if (fault === "index") vault.visible.mockResolvedValueOnce(false)
      expect(await run()).toMatchObject({ outcome: "write_unknown", memoryId: "page" })
      const original = rows[0].content
      rows[0].content = "partial"
      expect(await reconcilePending(vault, plan)).toMatchObject({
        outcome: "write_unknown",
      })
      expect(markers()).toHaveLength(1)
      rows[0].content =
        original + "\n---\n\n## Reviewed (2026-01-12)\n\n**Verdict:** rejected"
      rows[0].status = "rejected"
      expect(await reconcilePending(vault, { ...plan, candidate: null })).toMatchObject({
        outcome: "duplicate",
      })
      expect(markers()).toEqual([])
      expect(vault.create).toHaveBeenCalledOnce()
      expect(rows[0].status).toBe("rejected")
    }
  )
})
