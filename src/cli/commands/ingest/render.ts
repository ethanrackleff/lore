import { digestToken, sourceKey, type Report } from "../../../core/ingest/types.js"

function escape(text: string) {
  return text
    .replace(/[\r\n]+/g, " ")
    .replace(/[\\`*_[\]<>~|#!{}&]/g, "\\$&")
    .replace(/^([+-]|\d+[.)]) /, "\\$1 ")
}
const next = {
  preview: "Review the excerpts and scope before requesting a live proposal.",
  created: "Inspect the proposed note in lore inbox before approving or rejecting it.",
  skipped: "Leave the vault unchanged. Select a PR with a supported decision and reason.",
  needs_review: "Compare the source and any matching notes manually.",
  duplicate: "Keep the existing note and its review status.",
  incomplete: "Retry with a fresh, complete read.",
  error: "Correct the reported problem before retrying.",
  write_unknown:
    "Reconcile the pending marker and verify the page in the vault before retrying.",
}
export function renderBody(report: Report) {
  const c = report.candidate!,
    s = report.source!,
    engine = report.engine!
  return [
    `**Choice** — ${escape(c.choice)}`,
    `**Reason** — ${escape(c.reason)}`,
    ...(c.alternative ? [`**Alternative** — ${escape(c.alternative)}`] : []),
    `**Scope** — ${c.appliesTo.map(escape).join(", ") || "No changed paths"}`,
    "**Evidence**",
    c.citations
      .map((q) => `- [${q.evidenceId}](${q.url}) — “${escape(q.excerpt)}”`)
      .join("\n"),
    "Selected because the merged change and cited text document a choice and its rationale. Check the interpretation against the source.",
    `[${escape(s.repo)} #${s.pr}](${s.url}) · Merge ${s.mergeSha}`,
    `Merged ${s.mergedAt} · Observed ${s.observedAt}`,
    `Source key: ${sourceKey(s)}`,
    `Revision: ${digestToken(s.contentHash)}`,
    `Extractor: ${[engine.name, engine.model, engine.revision, engine.digest?.replace(/^sha256:/, "")].filter(Boolean).join(" ")}`,
  ].join("\n\n")
}
export function renderReport(report: Report) {
  const { source, candidate, matches, reasons, warnings, memoryId, memoryUrl } = report
  return [
    `# GitHub ingest · ${report.outcome}`,
    `Mode: ${report.mode} · Inventory: ${report.inventory}`,
    ...(candidate
      ? [`## ${escape(candidate.title)}`, renderBody(report)]
      : source
        ? [`[${escape(source.repo)} #${source.pr}](${source.url}) · ${sourceKey(source)}`]
        : []),
    ...reasons.map((r) => `Reason: ${r}`),
    ...warnings.map((w) => `Warning: ${w}`),
    ...matches.map((m) => `Match: [${m.id}](${m.url}) · ${m.reason}`),
    ...(memoryId ? [`Memory: [${memoryId}](${memoryUrl})`] : []),
    `Next: ${next[report.outcome]}`,
  ].join("\n\n")
}
