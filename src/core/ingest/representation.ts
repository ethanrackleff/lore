import type { Packet } from "./evidence.js"
import { usable } from "./passages.js"
import type { Candidate, EngineeringMemory } from "./types.js"

const labels = {
  when: "when",
  "applies when": "when",
  preserve: "preserve",
  invariant: "preserve",
  example: "example",
  "for example": "example",
} as const

function attachedContext(candidate: Candidate, packet: Packet) {
  const [citation] = candidate.citations
  if (candidate.citations.length !== 1 || packet.warnings.includes("excerpt_shortened"))
    return
  const sources = packet.excerpts.filter(
    (e) => e.kind === "pr" && e.id === citation.evidenceId
  )
  if (sources.length !== 1) return
  const parts = sources[0].text.split(citation.excerpt)
  if (parts.length !== 2) return
  const lines = parts[1].match(/^(?:\n| (?=For example, ))([^\n]+(?:\n[^\n]+)*)/i)
  if (!lines) return
  const fields: Pick<EngineeringMemory, "when" | "preserve" | "example"> = {}
  const excerpts: string[] = []
  for (const line of lines[1].split("\n")) {
    const match = line.match(
      /^(?:[-*] )?(?:\*\*)?(when|applies when|preserve|invariant|example|for example)(?:\*\*)?[:,](?:\*\*)? (.+)$/i
    )
    if (!match) break
    const key = labels[match[1].toLowerCase() as keyof typeof labels]
    const value = match[2]
    if (fields[key] || !usable(value) || !usable(line)) return
    fields[key] = value
    const previous = excerpts.at(-1)
    if (previous && previous.length + 1 + line.length <= 240)
      excerpts[excerpts.length - 1] = previous + "\n" + line
    else excerpts.push(line)
  }
  if (!excerpts.length || excerpts.length > 2) return
  return { fields, citations: excerpts.map((excerpt) => ({ ...citation, excerpt })) }
}

export function contextualize(candidate: Candidate, packet: Packet): Candidate {
  const { choice } = candidate
  const when =
    choice.match(/^(?:when|if) ([^,]+), /i)?.[1] ??
    choice.match(/(?<!\bnot )\bonly when (.+)$/i)?.[1]
  const context = attachedContext(candidate, packet)
  if (when && context?.fields.when && when !== context.fields.when) return candidate
  return {
    ...candidate,
    ...(when && usable(when) ? { when } : {}),
    ...context?.fields,
    citations: [...candidate.citations, ...(context?.citations ?? [])],
  }
}

export function decisionFields(memory: EngineeringMemory): [string, string][] {
  const fields: [string, string][] = [["Choice", memory.choice]]
  if (memory.when) fields.push(["When", memory.when])
  if (memory.preserve) fields.push(["Preserve", memory.preserve])
  if (memory.example) fields.push(["Example", memory.example])
  fields.push(["Reason", memory.reason])
  return fields
}

export function decisionSynopsis(memory: EngineeringMemory, limit: number) {
  let text = memory.choice.replace(/\s+/gu, " ")
  if (text.length > limit) return text.slice(0, limit).replace(/[\uD800-\uDBFF]$/, "")
  for (const [label, value] of decisionFields(memory).slice(1)) {
    const compact = value.replace(/\s+/gu, " ")
    if (text.includes(compact)) continue
    const clause = " · " + label + " — " + compact
    if (text.length + clause.length <= limit) text += clause
  }
  return text
}
