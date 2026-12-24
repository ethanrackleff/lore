import { Command } from "commander"
import { parsePositiveDecimalInteger, type CliParseResult } from "../parse.js"
import {
  emptyReport,
  IngestError,
  repoSchema,
  type Report,
} from "../../core/ingest/types.js"
import { prepare, packetFor, sensitive, isRoutine } from "../../core/ingest/evidence.js"
import { conflict, rules, validateLesson } from "../../core/ingest/extract.js"
import { classify, preflight } from "../../core/ingest/planner.js"
import { loadFixture } from "../../ingest/fixture.js"
import { readGithub } from "../../ingest/github.js"
import { validModel, ollama, promptVersion } from "../../ingest/ollama.js"
import { openVault } from "./ingest/vault.js"
import { reconcilePending, writeProposal } from "./ingest/writer.js"
import { renderReport } from "./ingest/render.js"

interface Flags {
  fixture?: string
  repo?: string
  pr?: string
  project?: string
  extract?: string
  model?: string
  writeCandidates?: boolean
  dryRun?: boolean
  json?: boolean
}
type Input =
  | { fixture: string }
  | { repo: string; pr: number; project?: string; model?: string }
function parse(flags: Flags): CliParseResult<Input> {
  const {
    fixture,
    repo,
    pr,
    project,
    model,
    writeCandidates,
    dryRun,
    extract = "rules",
  } = flags
  if (writeCandidates && dryRun) return { ok: false, message: "conflicting_modes" }
  if (fixture !== undefined) {
    if (
      !fixture.trim() ||
      [repo, pr, project, model].some((v) => v !== undefined) ||
      writeCandidates ||
      extract !== "rules"
    )
      return { ok: false, message: "invalid_fixture_flags" }
    return { ok: true, value: { fixture } }
  }
  if (!repo || !repoSchema.safeParse(repo).success || sensitive(repo))
    return { ok: false, message: "invalid_repo" }
  const n = parsePositiveDecimalInteger("--pr", pr ?? "")
  if (!n.ok) return { ok: false, message: "invalid_pr" }
  if (
    (writeCandidates && !project) ||
    (project !== undefined && (!project.trim() || project.trim() !== project))
  )
    return { ok: false, message: "invalid_project" }
  if (extract !== "rules" && extract !== "ollama")
    return { ok: false, message: "invalid_extractor" }
  if (extract === "ollama" ? !model || !validModel(model) : model !== undefined)
    return { ok: false, message: "invalid_model" }
  return { ok: true, value: { repo, pr: n.value, project, model } }
}

export async function runIngest(flags: Flags): Promise<Report> {
  let report = emptyReport(!!flags.writeCandidates)
  let stage = "input"
  try {
    const parsed = parse(flags)
    if (!parsed.ok) throw new IngestError(parsed.message)
    const input = parsed.value
    stage = "project"
    const vault =
      "project" in input && input.project ? await openVault(input.project) : null
    stage = "fixture"
    const fixture = "fixture" in input ? await loadFixture(input.fixture) : null
    if (fixture) report.inventory = "fixture"
    stage = fixture ? "fixture" : "github"
    const data = prepare(
      "repo" in input ? await readGithub(input.repo, input.pr) : fixture!.snapshot
    )
    report = preflight(report, data)
    if (report.outcome !== "preview") return report
    stage = "inventory"
    const notes = vault ? await vault.inventory() : (fixture?.inventory.notes ?? [])
    if (vault) report.inventory = "checked"
    const projectId = vault?.projectId ?? fixture?.inventory.projectId
    if (projectId) report = classify(report, notes, projectId)
    if (vault && flags.writeCandidates) {
      stage = "recovery"
      report = await reconcilePending(vault, report)
    }
    if (report.outcome !== "preview") return report
    stage = "extraction"
    if (isRoutine(data))
      return { ...report, outcome: "skipped", reasons: ["no_decision"] }
    const packet = packetFor(data)
    report.warnings = packet.warnings
    const hold = conflict(packet)
    if (hold) return { ...report, outcome: "needs_review", reasons: [hold] }
    let output: unknown
    if ("model" in input && input.model) {
      report.engine = { name: "ollama", model: input.model, revision: promptVersion }
      const model = await ollama(packet, input.model)
      report.engine = model.engine
      output = model.output
    } else {
      report.engine = { name: "rules", model: null, revision: "rules-v2-context" }
      output = { lesson: rules(packet) }
    }
    const candidate = validateLesson(output, packet, data.source)
    if (!candidate) return { ...report, outcome: "skipped", reasons: ["no_decision"] }
    report = { ...report, candidate }
    if (projectId) report = classify(report, notes, projectId)
    if (vault && flags.writeCandidates && report.outcome === "preview") {
      stage = "write"
      return await writeProposal(vault, report, (fresh) =>
        classify(report, fresh, vault.projectId)
      )
    }
    return report
  } catch (error) {
    const err = error instanceof IngestError ? error : new IngestError(stage + "_failed")
    return {
      ...report,
      outcome: err.outcome,
      candidate: null,
      reasons: [err.reason],
      inventory:
        stage === "inventory" ||
        stage === "project" ||
        err.reason.startsWith("inventory_")
          ? "failed"
          : report.inventory,
      warnings: [...report.warnings, ...err.warnings].sort(),
    }
  }
}

export function makeIngestCommand() {
  const command = new Command("ingest").description(
    "Preview engineering lessons and propose notes for review"
  )
  command
    .command("github")
    .description("Check one merged public PR or a synthetic offline fixture")
    .option("--fixture <file>", "Read a version 1 fixture offline using rules")
    .option("--repo <owner/repo>", "Public GitHub repository")
    .option("--pr <number>", "Merged pull request number")
    .option("--project <name>", "Check an exact active Lore project for duplicates")
    .option("--extract <engine>", "rules (default) or ollama")
    .option("--model <name>", "Installed local model, required only for ollama")
    .option("--dry-run", "Preview only (default)")
    .option("--write-candidates", "Create one proposed note in an explicit live project")
    .option("--json", "Print a single versioned JSON report")
    .addHelpText(
      "after",
      "\nExample:\n  lore ingest github --fixture tests/fixtures/ingest/cap.json --json"
    )
    .action(async (flags: Flags) => {
      const report = await runIngest(flags)
      console.log(flags.json ? JSON.stringify(report) : renderReport(report))
      if (["incomplete", "error", "write_unknown"].includes(report.outcome)) {
        console.error("Ingest failed:", report.reasons.join(", "), ...report.warnings)
        process.exit(1)
        return
      }
    })
  return command
}
export const ingestCommand = makeIngestCommand()
