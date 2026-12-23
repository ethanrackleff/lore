import { spawnSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { fileURLToPath, pathToFileURL } from "node:url"
import { parseArgs } from "node:util"

export const manifest = JSON.parse(
  readFileSync(new URL("manifest.json", import.meta.url), "utf8")
)

export const holdout = JSON.parse(
  readFileSync(new URL("holdout.json", import.meta.url), "utf8")
)

export function assess(row, report) {
  const { source, outcome, candidate, reasons, engine } = report
  const result = {
    pr: row.pr,
    label: row.label,
    outcome,
    reasons,
    engine,
    contentHash: source?.contentHash ?? null,
  }
  if (
    report.version !== 1 ||
    report.mode !== "dry_run" ||
    report.inventory !== "unchecked" ||
    !["skipped", "needs_review", "preview"].includes(outcome)
  ) {
    return { ...result, verdict: "error", warnings: report.warnings }
  }
  if (!source && outcome === "skipped" && reasons.includes("sensitive_source")) {
    return { ...result, verdict: "abstained_unverified" }
  }
  if (
    !source ||
    source.url !== row.url ||
    source.pr !== row.pr ||
    Date.parse(source.mergedAt) !== Date.parse(row.mergedAt) ||
    source.mergeSha !== row.mergeSha ||
    source.contentHash !== row.contentHash
  ) {
    return { ...result, verdict: "source_changed" }
  }
  if (outcome !== "preview") return { ...result, verdict: "abstained" }
  if (!candidate?.citations?.length) return { ...result, verdict: "error" }
  return {
    ...result,
    verdict: row.label === "decision" ? "human_review" : "false_positive",
    choice: candidate.choice,
    rationale: candidate.reason,
    links: candidate.citations.map((c) => c.url),
    expected: row.expectedEvidence,
  }
}

export function evaluate(cases, preview) {
  const rows = []
  const rejectedOutput = [
    "invalid_citation",
    "invalid_extraction",
    "unsupported_claim",
    "unsafe_extraction",
    "invalid_model_response",
  ]
  for (const row of cases) {
    const report = preview(row)
    const result = assess(row, report)
    rows.push(result)
    if (
      result.verdict === "error" &&
      !result.reasons?.some((reason) => rejectedOutput.includes(reason))
    )
      break
  }
  const count = (verdict) => rows.filter((r) => r.verdict === verdict).length
  return {
    version: 1,
    complete: rows.length === cases.length && !count("error") && !count("source_changed"),
    requested: cases.length,
    errors: count("error"),
    sourceChanges: count("source_changed"),
    proposalsPendingReview: count("human_review"),
    falsePositives: count("false_positive"),
    abstentions: count("abstained"),
    unverifiedAbstentions: count("abstained_unverified"),
    rows,
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const {
    values: { model, pr, unseen },
  } = parseArgs({
    options: {
      model: { type: "string" },
      pr: { type: "string" },
      unseen: { type: "boolean" },
    },
  })
  const study = unseen ? holdout : manifest
  const cases = study.cases.filter((row) => pr === undefined || String(row.pr) === pr)
  if (!cases.length || (model !== undefined && !model.trim()))
    throw Error("Use a manifest PR number and a nonempty model name")
  const result = evaluate(cases, (row) => {
    const args = [
      fileURLToPath(new URL("../../dist/cli.js", import.meta.url)),
      "ingest",
      "github",
      "--repo",
      study.repo,
      "--pr",
      String(row.pr),
      "--dry-run",
      "--json",
      ...(model ? ["--extract", "ollama", "--model", model] : []),
    ]
    const run = spawnSync(process.execPath, args, { encoding: "utf8", timeout: 480_000 })
    try {
      return JSON.parse(run.stdout)
    } catch {
      return { outcome: "error", reasons: ["preview_failed"] }
    }
  })
  console.log(JSON.stringify(result, null, 2))
  if (!result.complete) process.exitCode = 1
}
