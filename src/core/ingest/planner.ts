import { digestToken, sourceKey, type Note, type Report, type Source } from "./types.js"
import type { Prepared } from "./evidence.js"

function sameLink(content: string, source: Source) {
  return [
    ...content.matchAll(/https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+(?![\w-])/gi),
  ].some((m) => m[0].toLowerCase() === source.url.toLowerCase())
}
function similar(note: Note, report: Report) {
  const c = report.candidate
  if (!c) return false
  const plain = note.content.replace(/\\([^\w\s]|_)/g, "$1")
  if (
    !c.appliesTo.some((path) => {
      const escaped = path.replace(/[.*+?^$()|[\]{}\\]/g, "\\$&")
      return new RegExp("(?<![\\w./-])" + escaped + "(?![\\w./-])", "u").test(plain)
    })
  )
    return false
  const words = (t: string) => new Set(t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
  const a = words(c.title + " " + c.choice)
  const choice = plain.match(/^\*\*Choice\*\* — (.+)$/m)?.[1]
  return [note.synopsis, choice].some((text) => {
    if (text === undefined) return false
    const b = words(note.title + " " + text)
    const union = new Set([...a, ...b])
    return union.size > 0 && [...a].filter((w) => b.has(w)).length / union.size >= 0.7
  })
}

export function classify(report: Report, notes: Note[], projectId: string): Report {
  const source = report.source!
  const key = sourceKey(source)
  const rows = notes.filter(
    (n) => !n.projectIds.length || n.projectIds.includes(projectId)
  )
  const exact = rows.filter((n) => n.keywords.includes(key))
  function result(found: Note[], reason: string): Report {
    return {
      ...report,
      outcome: reason === "exact_match" ? "duplicate" : "needs_review",
      candidate: null,
      reasons: [reason],
      matches: found
        .map(({ id, url }) => ({ id, url, reason }))
        .sort((a, b) => a.id.localeCompare(b.id)),
    }
  }
  if (exact.length > 1) return result(exact, "multiple_matches")
  if (exact.length) {
    const note = exact[0]
    if (note.projectIds.length !== 1) return result(exact, "ambiguous_scope")
    if (!note.content.trim()) return result(exact, "missing_body")
    const hashes = note.keywords.filter((k) => k.startsWith("sha256:"))
    const bodyKeys = note.content.match(/\bghpr:v1:\d+:\d+\b/g) ?? []
    const bodyHashes = note.content.match(/\bsha256:[a-f0-9]{64}\b/g) ?? []
    if (
      hashes.length !== 1 ||
      note.keywords.filter((k) => k.startsWith("ghpr:v1:")).length !== 1 ||
      bodyKeys.length !== 1 ||
      bodyKeys[0] !== key ||
      bodyHashes.length !== 1 ||
      hashes[0] !== bodyHashes[0]
    )
      return result(exact, "inconsistent_markers")
    if (hashes[0] !== digestToken(source.contentHash))
      return result(exact, "changed_revision")
    if (
      !/https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+/.test(note.content) ||
      !note.content.includes(source.mergeSha) ||
      !note.content.includes("Evidence") ||
      !note.content.includes("Reason")
    )
      return result(exact, "incomplete_body")
    return result(exact, "exact_match")
  }
  const legacy = rows.filter(
    (n) =>
      sameLink(n.content, source) ||
      n.content.match(/\bghpr:v1:\d+:\d+\b/g)?.includes(key)
  )
  if (legacy.length) return result(legacy, "legacy_link")
  const overlaps = rows.filter((n) => similar(n, report))
  if (overlaps.length) return result(overlaps, "similar_choice")
  return report
}
export function preflight(report: Report, data: Prepared): Report {
  if (data.unsafe) return { ...report, outcome: "skipped", reasons: ["sensitive_source"] }
  return { ...report, source: data.source, warnings: data.warnings }
}
