import { confirmed, passages, reversed } from "./passages.js"
import { contextualize } from "./representation.js"
import { normalize, sensitive, type Packet } from "./evidence.js"
import {
  IngestError,
  extractionSchema,
  sourceKey,
  type Candidate,
  type Evidence,
  type Lesson,
  type Source,
} from "./types.js"

export function conflict(packet: Packet) {
  const { excerpts } = packet
  if (packet.gap) return "context_gap"
  const claims = new Set(
    passages(packet)
      .filter((p) => p.explicit)
      .map((p) => p.lesson.choice.toLowerCase())
  )
  if (claims.size > 1) return "multiple_decisions"
  if (
    excerpts.some(
      (e, i) =>
        e.state === "CHANGES_REQUESTED" &&
        !excerpts
          .slice(i + 1)
          .some(
            (later) =>
              later.state === "APPROVED" ||
              (later.state !== "DISMISSED" && confirmed(later.text))
          )
    )
  )
    return "unresolved_review"
  if (excerpts.some((e) => reversed(e.text))) return "conflicting_evidence"
  return null
}

export function rules(packet: Packet): Lesson | null {
  return passages(packet).find((p) => p.explicit)?.lesson ?? null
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
  const supported = passages(packet).some(
    ({ lesson: expected }) =>
      expected.choice === choice &&
      (expected.title.toLowerCase() === title.toLowerCase() ||
        choice.toLowerCase() === title.toLowerCase()) &&
      expected.reason === reason &&
      expected.citations.length === citations.length &&
      expected.citations.every((c) =>
        citations.some(
          (other) => other.evidenceId === c.evidenceId && other.excerpt === c.excerpt
        )
      )
  )
  if (
    !supported ||
    (alternative && !citations.some((c) => c.excerpt.includes(alternative))) ||
    conflict(packet)
  )
    throw new IngestError("unsupported_claim")
  const paths = [
    ...new Set(
      cited.flatMap((e) => (e.path && packet.paths.includes(e.path) ? [e.path] : []))
    ),
  ]
  return contextualize(
    {
      ...lesson,
      key: sourceKey(source),
      appliesTo: paths.length ? paths : packet.paths,
      citations,
    },
    packet
  )
}
