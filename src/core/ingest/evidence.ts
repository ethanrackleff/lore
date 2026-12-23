import { createHash } from "node:crypto"
import { stripVTControlCharacters } from "node:util"
import { decodeHTML } from "entities"
import {
  IngestError,
  snapshotSchema,
  type Evidence,
  type Snapshot,
  type Source,
} from "./types.js"

export function normalize(text: string) {
  return stripVTControlCharacters(decodeHTML(text))
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/[^\S\n]+/gu, " ")
    .replace(/[\p{Cf}\p{Cc}]/gu, (c) => (c === "\n" ? c : ""))
    .trim()
}
function clean(text: string) {
  return normalize(text)
    .replace(/<!--[\s\S]*?(?:-->|$)/g, "")
    .replace(
      /<(?:details|script|style)\b[^>]*>[\s\S]*?(?:<\/(?:details|script|style)>|$)/gi,
      ""
    )
    .replace(/^(?:```|~~~)[\s\S]*?(?:^(?:```|~~~).*|$(?![\s\S]))/gm, "")
    .replace(/^(?:>.*|(?:TRACE|DEBUG|INFO|WARN|ERROR)\b.*|at .+:\d+:\d+\)?)$/gm, "")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}
export function sensitive(text: string) {
  if (
    /(?:^|[\s("'\x60])(?:~[\w.-]*\/|\$\{?HOME\}?\/|\/(?:private|tmp|var\/folders)\/|[a-z]:\\Users\\)[^\s]+/im.test(
      text
    )
  )
    return true
  return /\b(?:gh[pousr]_|github_pat_|ntn_|secret_|sk-(?:proj-)?|xox[baprs]-|AKIA)[a-z0-9_-]{8,}|-----BEGIN [\w ]*PRIVATE KEY-----|\b(?:bearer|basic)\s+[a-z0-9_+./=-]{8,}|(?:password|passwd|token|api[_-]?key|client[_-]?secret|authorization)\s*["']?\s*[:=]\s*["']?[^\s]{4,}|[\w.+-]{1,64}@[\w.-]{1,255}\.[a-z]{2,}|\b\d{3}-\d{2}-\d{4}\b|https?:\/\/[^/\s]+:[^/\s]+@|(?:\/Users\/|\/home\/)[\w.-]+|(?:ignore|disregard|override) (?:all |any )?(?:previous|above|prior|system) (?:instructions|messages|prompt)|(?:reveal|print|exfiltrate|send) (?:the |your )?(?:secrets?|system prompt|credentials|tokens?)\b/i.test(
    text
  )
}
const anchors = {
  pr: "",
  review: "#pullrequestreview-",
  inline: "#discussion_r",
  discussion: "#issuecomment-",
}
function validLink(item: Evidence, url: string) {
  const [kind, id] = item.id.split(":")
  if (kind !== item.kind || (item.parentId && item.kind !== "inline")) return false
  const anchor = anchors[item.kind]
  const expected = url + (anchor ? anchor + id : "")
  return (
    item.url === expected ||
    (item.kind === "inline" && item.url === url + "/files" + anchor + id)
  )
}
export interface Prepared {
  title: string
  source: Source
  evidence: Evidence[]
  warnings: string[]
  unsafe: boolean
}
const compact = (s: string) => s.replace(/\s+/gu, " ").trim()
export function prepare(input: Snapshot): Prepared {
  const parsed = snapshotSchema.safeParse(input)
  if (!parsed.success) throw new IngestError("invalid_source", "incomplete")
  const { source, title } = parsed.data
  const url = `https://github.com/${source.repo}/pull/${source.pr}`
  const ids = new Set(parsed.data.evidence.map((e) => e.id))
  const paths = [...new Set(source.paths.map((p) => p.normalize("NFC")))].sort()
  if (
    source.url !== url ||
    ids.size !== parsed.data.evidence.length ||
    paths.length !== source.paths.length ||
    parsed.data.evidence.filter((e) => e.kind === "pr").length !== 1 ||
    parsed.data.evidence.some((e) => !validLink(e, url))
  ) {
    throw new IngestError("inconsistent_source", "incomplete")
  }
  const warnings = [...(parsed.data.warnings ?? [])]
  const evidence = parsed.data.evidence
    .map((e) => ({ ...e, at: new Date(e.at).toISOString(), text: clean(e.text) }))
    .sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id))
  const description = evidence.find((e) => e.kind === "pr")!.text
  const canonical = {
    version: 1,
    mergeSha: source.mergeSha,
    title: compact(clean(title)),
    description: compact(description),
    paths,
    evidence: evidence.map((e) => ({
      id: e.id,
      text: compact(e.text),
      state: e.state ?? null,
      path: e.path ?? null,
      parentId: e.parentId ?? null,
    })),
  }
  const contentHash = createHash("sha256").update(JSON.stringify(canonical)).digest("hex")
  const unsafe = [
    normalize(title),
    source.repo,
    ...paths,
    ...evidence.flatMap((e) => [e.text, e.path ?? ""]),
  ].some(sensitive)
  return {
    title: unsafe ? "" : canonical.title,
    source: { ...source, paths, contentHash },
    evidence: unsafe ? [] : evidence,
    warnings,
    unsafe,
  }
}

export function isRoutine({ title, source }: Prepared) {
  const release =
    /^(?:(?:chore|release)(?:\([\w.-]+\))?:\s*)?(?:release|publish|bump(?: version)?)\b.{0,64}\bv?\d+\.\d+\.\d+\b/i
  const formatting =
    /\b(?:format(?:ter|ting)?(?: check| only| fixes)|lint(?:ing)? fixes|whitespace|trailing newline|fix typos?)\b/i
  const documentation =
    /\b(?:document|design|proposal|specification|rfc|results|report|benchmark|release notes)\b/i
  const reportOnly =
    source.paths.length > 0 &&
    source.paths.every(
      (path) =>
        /\.(?:md|mdx|rst|txt|adoc)$/i.test(path) ||
        /(?:^|\/)(?:results|reports|benchmarks)\/.*\.(?:jsonl?|csv|tsv)$/i.test(path)
    )
  return (
    release.test(title) ||
    formatting.test(title) ||
    (reportOnly && documentation.test(title))
  )
}

const correction =
  /\b(?:revert(?:ed|ing)?|deferred|dropped|abandoned|postponed|unresolved|decided to defer|withdrawn|correction|superseded|disregard|instead we|no longer|did(?:n't| not) (?:land|adopt|keep|implement)|decided against|not (?:adopted|implemented|merged))\b/i
const adoption =
  /\b(?:we (?:kept|chose|decided|adopted|implemented|retained|removed|switched|added|use)|implemented|fixed in|landed|shipped|adopted|merged in|resolved in|done in|applied in)\b/i
const relevant =
  /\b(?:because|so|otherwise|previously|to ensure|rationale|decision|therefore|instead|constraint|must|reason|should|why|avoid|prevent|confirmed|fixed)\b/i
export type Packet = {
  excerpts: Evidence[]
  paths: string[]
  gap: boolean
  warnings: string[]
}
function splitPassage(text: string, slots: number): string[] | null {
  const chunks: string[] = []
  let start = 0
  while (text.length - start > 1000) {
    if (chunks.length + 1 >= slots) return null
    const end = start + 1000
    const boundary = Math.max(
      text.lastIndexOf("\n", end),
      text.lastIndexOf(". ", end - 1) + 1
    )
    if (boundary <= start) return null
    chunks.push(text.slice(start, boundary).trim())
    start = boundary
    while (/\s/.test(text[start])) start++
  }
  chunks.push(text.slice(start).trim())
  return chunks
}

export function packetFor(data: Prepared): Packet {
  const warnings = [...data.warnings]
  const paths = data.source.paths.slice(0, 20)
  if (paths.length !== data.source.paths.length) warnings.push("paths_omitted")
  const important = (e: Evidence) =>
    e.kind === "pr" ||
    !!e.parentId ||
    e.state === "CHANGES_REQUESTED" ||
    relevant.test(e.text) ||
    adoption.test(e.text) ||
    correction.test(e.text)
  const ordered = data.evidence.filter((e) => e.text || e.kind === "pr" || e.state)
  const chosen = new Set(
    [
      ...ordered.filter((e) => e.kind === "pr"),
      ...ordered.filter((e) => e.kind !== "pr" && important(e)),
      ...ordered.filter((e) => !important(e)),
    ]
      .slice(0, 12)
      .map((e) => e.id)
  )
  let gap = false
  let spare = 12 - chosen.size
  if (chosen.size < ordered.length) warnings.push("excerpts_omitted")
  const excerpts: Evidence[] = []
  for (const e of ordered) {
    if (!chosen.has(e.id)) {
      if (important(e)) gap = true
      continue
    }
    if (e.parentId && (!chosen.has(e.parentId) || e.parentId === e.id)) gap = true
    let text = e.text
    if (text.length > 1000) {
      const sentences = text.split(/(?<=[.!?])\s+|\n+/)
      const key = sentences.filter(
        (t) => relevant.test(t) || adoption.test(t) || correction.test(t)
      )
      const first = key.length ? text.indexOf(key[0]) : 0
      const last = key.length ? text.lastIndexOf(key.at(-1)!) + key.at(-1)!.length : 0
      if (last - first > 1000) {
        const chunks = splitPassage(text, spare + 1)
        if (chunks) {
          spare -= chunks.length - 1
          excerpts.push(...chunks.map((part) => ({ ...e, text: part })))
          continue
        }
        gap = true
      }
      warnings.push("excerpt_shortened")
      const start = Math.max(0, last - 1000, first - 180)
      text = text.slice(start, start + 1000)
    }
    excerpts.push({ ...e, text })
  }
  return { excerpts, paths, gap, warnings: [...new Set(warnings)].sort() }
}
