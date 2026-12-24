import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { makeIngestCommand, runIngest } from "./ingest.js"
import { trapProcessExit } from "../test-helpers.js"
import { openVault } from "./ingest/vault.js"
import { readGithub } from "../../ingest/github.js"
import { loadFixture } from "../../ingest/fixture.js"
import { ollama } from "../../ingest/ollama.js"
import { IngestError } from "../../core/ingest/types.js"
import { renderBody, renderReport } from "./ingest/render.js"

vi.mock("./ingest/vault.js", () => ({ openVault: vi.fn() }))
vi.mock("../../ingest/github.js", () => ({ readGithub: vi.fn() }))
vi.mock("../../ingest/ollama.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../ingest/ollama.js")>()),
  ollama: vi.fn(),
}))
const cap = "tests/fixtures/ingest/cap.json"
const live = ["--repo", "example-labs/test", "--pr", "42"]
const flags = { repo: "example-labs/test", pr: "42" }
const run = (...args: string[]) =>
  makeIngestCommand().parseAsync(["github", ...args], { from: "user" })

describe("ingest github", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {})
    vi.spyOn(console, "error").mockImplementation(() => {})
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.clearAllMocks()
    vi.unstubAllEnvs()
  })

  it.each(["cap", "routine"])("renders %s from only a fixture", async (name) => {
    const args = ["--fixture", `tests/fixtures/ingest/${name}.json`]
    await run(...args)
    await run(...args, "--json")
    expect(console.log).toHaveBeenCalledTimes(2)
    const calls = vi.mocked(console.log).mock.calls
    expect(calls[0][0]).toMatchSnapshot()
    expect(JSON.parse(calls[1][0])).toMatchSnapshot()
    expect(console.error).not.toHaveBeenCalled()
    expect(readGithub).not.toHaveBeenCalled()
    expect(openVault).not.toHaveBeenCalled()
    expect(ollama).not.toHaveBeenCalled()
  })
  it.each(
    [
      [],
      ["--pr", "1"],
      ["--repo", "only/repo"],
      ["--fixture", cap, ...live],
      ["--fixture", cap, "--project", "sandbox"],
      ["--fixture", cap, "--write-candidates"],
      ["--fixture", cap, "--extract", "ollama", "--model", "local"],
      [...live, "--write-candidates"],
      [...live, "--dry-run", "--write-candidates", "--project", "test"],
      [...live, "--model", "test"],
      [...live, "--extract", "ollama"],
      [...live, "--extract", "remote"],
      [...live, "--project", " "],
      [...live, "--extract", "ollama", "--model", "test:cloud"],
      ...[
        "https://github.com/o/r",
        "../repo",
        "a/..",
        "o/r/sub",
        "a/b?c",
        "a/%2e%2e",
      ].map((repo) => ["--repo", repo, "--pr", "1"]),
      ...["0", "-1", "1e3", "1.1", "+2", "9007199254740992", "3abc"].map((n) => [
        "--repo",
        "a/b",
        "--pr",
        n,
      ]),
    ].map((args) => ({ args }))
  )("rejects $args before side effects", async ({ args }) => {
    const exit = trapProcessExit()
    await run(...args, "--json")
    expect(exit.exitCodes).toEqual([1])
    expect(console.error).toHaveBeenCalledTimes(1)
    expect(console.error).toHaveBeenCalledWith("Ingest failed:", expect.any(String))
    expect(console.log).toHaveBeenCalledTimes(1)
    expect(JSON.parse(vi.mocked(console.log).mock.calls[0][0])).toMatchObject({
      outcome: "error",
      source: null,
      candidate: null,
    })
    expect(openVault).not.toHaveBeenCalled()
    expect(readGithub).not.toHaveBeenCalled()
  })
  it("resolves the exact active project before GitHub and hides provider errors", async () => {
    vi.mocked(openVault).mockRejectedValueOnce(new Error("private value"))
    const exit = trapProcessExit()
    await run(...live, "--project", "missing", "--json")
    expect(readGithub).not.toHaveBeenCalled()
    expect(console.log).toHaveBeenCalledTimes(1)
    expect(console.error).toHaveBeenCalledTimes(1)
    expect(exit.exitCodes).toEqual([1])
    expect(vi.mocked(console.log).mock.calls[0][0]).not.toContain("private value")
  })
  it("never initializes the vault on an unscoped live preview", async () => {
    vi.mocked(readGithub).mockResolvedValueOnce((await loadFixture(cap)).snapshot)
    expect(await runIngest(flags)).toMatchObject({
      outcome: "preview",
      inventory: "unchecked",
    })
    expect(openVault).not.toHaveBeenCalled()
  })
  it("preserves a checked inventory when local recovery storage is unsafe", async () => {
    vi.stubEnv("HOME", process.cwd())
    vi.mocked(readGithub).mockResolvedValueOnce((await loadFixture(cap)).snapshot)
    const create = vi.fn()
    vi.mocked(openVault).mockResolvedValueOnce({
      inventory: async () => [],
      projectId: "sandbox",
      vaultId: "vault",
      create,
    } as unknown as Awaited<ReturnType<typeof openVault>>)
    const result = await runIngest({
      ...flags,
      project: "sandbox",
      writeCandidates: true,
    })
    expect(result).toMatchObject({
      outcome: "error",
      inventory: "checked",
      reasons: ["unsafe_state_directory"],
    })
    expect(renderReport(result)).toContain("Check ~/.local/state/lore/ingest")
    expect(create).not.toHaveBeenCalled()
  })
  it("does not disclose risky material to the model or the report", async () => {
    const { snapshot } = await loadFixture(cap)
    snapshot.evidence[0].text += "\npassword=sample-leak"
    vi.mocked(readGithub).mockResolvedValueOnce(snapshot)
    const report = await runIngest({ ...flags, extract: "ollama", model: "example" })
    expect(report).toMatchObject({
      source: null,
      candidate: null,
      outcome: "skipped",
      reasons: ["sensitive_source"],
    })
    expect(JSON.stringify(report)).not.toContain("sample-leak")
    expect(ollama).not.toHaveBeenCalled()
  })
  it("holds routine metadata before calling a model", async () => {
    const { snapshot } = await loadFixture(cap)
    snapshot.title = "Release Widget 1.2.3"
    vi.mocked(readGithub).mockResolvedValueOnce(snapshot)
    const report = await runIngest({ ...flags, model: "local", extract: "ollama" })
    expect(report).toMatchObject({ outcome: "skipped", reasons: ["no_decision"] })
    expect(ollama).not.toHaveBeenCalled()
  })
  it("never substitutes rules when a model fails", async () => {
    vi.mocked(readGithub).mockResolvedValueOnce((await loadFixture(cap)).snapshot)
    vi.mocked(ollama).mockRejectedValueOnce(new IngestError("model_timeout"))
    expect(
      await runIngest({ ...flags, extract: "ollama", model: "local" })
    ).toMatchObject({ outcome: "error", candidate: null, reasons: ["model_timeout"] })
  })
  it("checks a changed revision before extraction even without a decision", async () => {
    const old = await runIngest({ fixture: cap })
    const { snapshot } = await loadFixture("tests/fixtures/ingest/routine.json")
    snapshot.source = (await loadFixture(cap)).snapshot.source
    snapshot.evidence[0].url = snapshot.source.url
    vi.mocked(readGithub).mockResolvedValueOnce(snapshot)
    const prior = {
      id: "abc",
      url: "https://notion.so/abc",
      projectIds: ["sandbox"],
      status: "rejected",
      title: "a",
      synopsis: "",
      content: renderBody(old),
      keywords: [old.candidate!.key, "sha256:" + old.source!.contentHash],
    }
    const create = vi.fn()
    vi.mocked(openVault).mockResolvedValueOnce({
      inventory: async () => [prior],
      projectId: "sandbox",
      create,
    } as unknown as Awaited<ReturnType<typeof openVault>>)
    const result = await runIngest({
      ...flags,
      project: "sandbox",
      model: "test",
      extract: "ollama",
    })
    expect(result).toMatchObject({
      outcome: "needs_review",
      reasons: ["changed_revision"],
      engine: null,
    })
    expect(ollama).not.toHaveBeenCalled()
    expect(create).not.toHaveBeenCalled()
  })
})
