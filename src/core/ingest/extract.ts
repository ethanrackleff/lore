import { adoption, correction, normalize, sensitive, type Packet } from "./evidence.js"
import {
  IngestError,
  extractionSchema,
  sourceKey,
  type Candidate,
  type Evidence,
  type Lesson,
  type Source,
} from "./types.js"

const speculative =
  /\b(?:maybe|perhaps|could we|should we|consider(?:ing)?|propos(?:e|ed|al)|suggest(?:ed|ion)?|tentative|we might|if we|might want to)\b/i
const explicit =
  /(?:^|(?<=[.!?])\s+|\n)(?:[-*] )?(We (?:kept|chose|retained|used|decided to|adopted|implemented|removed|switched to|added|preserved|rejected|disabled|enabled|use|keep) [^\n!?]{1,345}?) (?:because|so that) ([^\n!?]+?(?:\.(?=\s|$)|(?=\n|$)))/gi
const implemented =
  /(?:^|\n)(?:[-*] )?((?:Keep|Preserve|Reject|Skip|Use|Guard|Re-read|Require|Prevent|Propagate|Forward|Retain|Count|Check|Validate|Handle|Allow|Disable|Enable|Block|Avoid|Switch|Move|Refuse|Return)s? [^\n!?]{1,228}?) (?:because |so that |so |(?=to (?:prevent|avoid|ensure) ))\s*([^\n!?]+?(?:\.(?=\s|$)|(?=\n|$)))/gi
const fields =
  /(?:^|\n)[-* ]*(?:\*{0,2})Decision\s*:\s*\**([^\n]+)\n+\s*[-* ]*\**Rationale\s*:\s*\**([^\n]+)/gi
function adopted(e: Evidence, all: Evidence[]) {
  if (e.kind === "pr") return true
  if (e.state === "CHANGES_REQUESTED" || e.state === "DISMISSED") return false
  return (
    adoption.test(e.text) ||
    all.some(
      (reply) => reply.parentId === e.id && reply.at >= e.at && adoption.test(reply.text)
    )
  )
}
function pairs(e: Evidence) {
  return [
    ...e.text.matchAll(explicit),
    ...e.text.matchAll(fields),
    ...(e.kind === "pr" ? e.text.matchAll(implemented) : []),
  ].filter(
    (match) =>
      !speculative.test(match[0]) && !match[0].includes("?") && !/[.!?]\s/.test(match[1])
  )
}
export function conflict(packet: Packet) {
  const { excerpts } = packet
  if (packet.gap) return "context_gap"
  const claims = new Set(
    excerpts.flatMap((e) =>
      adopted(e, excerpts) ? pairs(e).map((m) => m[1].trim().toLowerCase()) : []
    )
  )
  if (claims.size > 1) return "multiple_decisions"
  if (
    excerpts.some(
      (e, i) =>
        e.state === "CHANGES_REQUESTED" &&
        !excerpts
          .slice(i + 1)
          .some((later) => later.state === "APPROVED" || adoption.test(later.text))
    )
  )
    return "unresolved_review"
  if (excerpts.some((e) => correction.test(e.text))) return "conflicting_evidence"
  return null
}
export function rules({ excerpts }: Packet): Lesson | null {
  for (const e of excerpts) {
    if (!adopted(e, excerpts)) continue
    for (const match of pairs(e)) {
      const choice = match[1].trim(),
        reason = match[2].trim()
      if (!choice || !reason || choice.length > 240 || reason.length > 240) continue
      const quote = match[0].trim()
      const citations = (quote.length <= 240 ? [quote] : [choice, reason]).map(
        (excerpt) => ({ evidenceId: e.id, excerpt })
      )
      if (e.kind !== "pr" && !adoption.test(e.text)) {
        const reply = excerpts.find((r) => r.parentId === e.id && adoption.test(r.text))!
        if (reply.text.length > 240) continue
        citations.push({ evidenceId: reply.id, excerpt: reply.text })
      }
      return {
        title: choice
          .replace(/^We /i, "")
          .replace(/^./, (s) => s.toUpperCase())
          .slice(0, 100),
        choice,
        reason,
        citations,
      }
    }
  }
  return null
}

export function validateLesson(
  raw: unknown,
  packet: Packet,
  source: Source
): Candidate | null {
  const parsed = extractionSchema.safeParse(raw)
  if (!parsed.success) throw new IngestError("invalid_extraction")
  const lesson = parsed.data.lesson
  if (!lesson) return null
  const { title, choice, reason, alternative } = lesson
  if (
    [
      title,
      choice,
      reason,
      alternative ?? "",
      ...lesson.citations.map((c) => c.excerpt),
    ].some(
      (t) => sensitive(t) || normalize(t) !== t || /https?:\/\/|ghpr:v1:|sha256:/i.test(t)
    )
  )
    throw new IngestError("unsafe_extraction")
  const cited: Evidence[] = []
  const citations = lesson.citations.map((c) => {
    const e = packet.excerpts.find(
      (e) => e.id === c.evidenceId && e.text.includes(c.excerpt)
    )
    if (!e) throw new IngestError("invalid_citation")
    cited.push(e)
    return { ...c, url: e.url }
  })
  const quotes = citations.map((c) => c.excerpt).join("\n")
  const contains = (text: string, claim: string) =>
    text.toLowerCase().includes(claim.toLowerCase())
  const supports = (claim: string) =>
    citations.flatMap((q, i) => (contains(q.excerpt, claim) ? [cited[i]] : []))
  const resolutions = citations.flatMap((q, i) =>
    adoption.test(q.excerpt) ? [cited[i]] : []
  )
  const linked = supports(choice).some((action) =>
    supports(reason).some((why) => {
      if (action.id === why.id) return adopted(action, resolutions)
      const thread =
        action.parentId === why.id ||
        why.parentId === action.id ||
        (!!action.parentId && action.parentId === why.parentId)
      const confirmed = resolutions.some(
        (e) => e.at >= action.at && e.at >= why.at && e.kind !== "pr"
      )
      return (
        confirmed &&
        (thread ||
          action.kind === "pr" ||
          why.kind === "pr" ||
          resolutions.includes(action))
      )
    })
  )
  if (
    !linked ||
    choice.toLowerCase() === reason.toLowerCase() ||
    !supports(title).length ||
    (alternative && !supports(alternative).length) ||
    speculative.test(quotes) ||
    correction.test(quotes)
  )
    throw new IngestError("unsupported_claim")
  const paths = [
    ...new Set(
      cited.flatMap((e) => (e.path && packet.paths.includes(e.path) ? [e.path] : []))
    ),
  ]
  return {
    ...lesson,
    key: sourceKey(source),
    appliesTo: paths.length ? paths : packet.paths,
    citations,
  }
}
