import { describe, expect, it } from "vitest"
import { packetFor, prepare } from "./evidence.js"
import { conflict, rules, validateLesson } from "./extract.js"
import { decisionSynopsis } from "./representation.js"
import { IngestError, type Evidence, type Lesson } from "./types.js"

const url = "https://github.com/fictional-labs/ledger/pull/31"
const journal = "src/journal.ts"
const locale = "src/locale.ts"
const fields =
  "**Decision:** Keep the journal marker.\n**Rationale:** A timeout can hide a committed row."

function inline(id: number, text: string, parent?: number, path = journal): Evidence {
  return {
    id: "inline:" + id,
    kind: "inline",
    path,
    text,
    url: url + "#discussion_r" + id,
    at: `2026-03-01T00:00:0${id}Z`,
    ...(parent ? { parentId: "inline:" + parent } : {}),
  }
}

function review(body: string, ...comments: Evidence[]) {
  const data = prepare({
    title: "Handle interrupted journal updates",
    source: {
      repoId: "4201",
      repo: "fictional-labs/ledger",
      pr: 31,
      url,
      mergeSha: "a".repeat(40),
      paths: [journal, locale],
      mergedAt: "2026-03-02T00:00:00Z",
      observedAt: "2026-03-03T00:00:00Z",
    },
    evidence: [
      { id: "pr:1", kind: "pr", url, at: "2026-03-01T00:00:00Z", text: body },
      ...comments,
    ],
  })
  const packet = packetFor(data)
  const validate = (lesson: Lesson | null) =>
    validateLesson({ lesson }, packet, data.source)
  function accepted(lesson: Lesson | null) {
    if (conflict(packet)) return null
    try {
      return validate(lesson)
    } catch (error) {
      if (!(error instanceof IngestError)) throw error
      return null
    }
  }
  return { packet, validate, accepted }
}

describe("engineering memory", () => {
  it("attaches adjacent evidence without relying on model-authored fields", () => {
    const block =
      "**When:** A write times out.\n- Preserve: Retry with the same ID.\nExample: Two submissions append one row."
    const { packet, validate } = review(fields + "\n" + block)
    const lesson = rules(packet)!
    const candidate = validate(lesson)!
    expect(candidate).toMatchObject({
      when: "A write times out.",
      preserve: "Retry with the same ID.",
      example: "Two submissions append one row.",
      citations: [{ excerpt: fields }, { evidenceId: "pr:1", excerpt: block, url }],
    })
    for (const key of ["when", "preserve", "example"])
      expect(() => validate({ ...lesson, [key]: "An invented instruction." })).toThrow(
        "invalid_extraction"
      )
  })

  it("splits longer context only between complete lines, within the citation budget", () => {
    const body = [
      "**Decision**: Keep the marker.",
      "**Reason**: Writes can time out.",
      "**When**: A write times out.",
      "Preserve: " + "one row ".repeat(14).trim(),
      "Example: " + "retry ".repeat(22).trim(),
    ].join("\n")
    const { packet, validate } = review(body)
    const result = validate(rules(packet))!
    expect(result.when).toBe("A write times out.")
    expect(result.citations).toHaveLength(3)
    expect(result.citations.map((c) => c.excerpt).join("\n")).toBe(body)
    for (const c of result.citations) expect(c.excerpt.length).toBeLessThanOrEqual(240)
  })

  it("keeps the primary evidence when context would exceed the citation budget", () => {
    const block = ["When", "Preserve", "Example"].map(
      (k) => k + ": " + "very long ".repeat(15).trim()
    )
    const { packet, validate } = review([fields, ...block].join("\n"))
    const result = validate(rules(packet))!
    expect(result).not.toHaveProperty("preserve")
    expect(result.citations).toEqual([{ evidenceId: "pr:1", url, excerpt: fields }])
  })

  it("retains a conditional choice and its exact inline example", () => {
    const { packet, validate } = review(
      "When a write times out, keep the marker because the row may exist. For example, retrying a saved write appends nothing."
    )
    const candidate = validate(rules(packet))!
    expect(candidate).toMatchObject({
      choice: "When a write times out, keep the marker",
      when: "a write times out",
      example: "retrying a saved write appends nothing.",
    })
    expect(decisionSynopsis(candidate, 500).match(/a write times out/g)).toHaveLength(1)
  })

  it.each([
    "\n\nExample: A new paragraph.",
    "\nUnrelated topic.\nPreserve: Keep this unrelated rule.",
    "\nWhen: A proposed change might be useful.",
    "\nExample: A draft.\nExample: A different draft.",
    "\nPreserve: https://example.org/",
    "\nExample: " + "x".repeat(241),
  ])("omits speculative, ambiguous or disconnected context %#", (suffix) => {
    const { packet, validate } = review(
      fields + suffix,
      inline(4, "Example: A different thread.")
    )
    const result = validate(rules(packet))!
    expect(result.choice).toBe("Keep the journal marker.")
    expect(result.citations).toHaveLength(1)
    expect(result).not.toHaveProperty("when")
    expect(result).not.toHaveProperty("preserve")
    expect(result).not.toHaveProperty("example")
  })

  it("fits whole clauses into the recall budget and keeps the evidence out of the synopsis", () => {
    const memory = {
      choice: "Keep the marker",
      when: "A retry starts.",
      preserve: "x".repeat(130),
      reason: "Avoid duplicate writes.",
    }
    const synopsis = decisionSynopsis(memory, 80)
    expect(synopsis).toBe(
      "Keep the marker · When — A retry starts. · Reason — Avoid duplicate writes."
    )
    expect(decisionSynopsis({ ...memory, choice: "A🌱" }, 2)).toBe("A")
  })
})

describe("adoption and rationale in review context", () => {
  it.each([
    [
      "an external behavior change",
      " ",
      "older clients no longer send sequence numbers.",
    ],
    ["a wrapped rationale", "\n", "a timeout can hide a committed row."],
  ])("keeps a merged decision with %s", (_name, separator, reason) => {
    const choice = "We kept the journal marker"
    const { packet, validate } = review(choice + separator + "because " + reason)
    expect(conflict(packet)).toBeNull()
    const candidate = validate(rules(packet))
    expect(candidate).toMatchObject({ choice, reason })
    expect(candidate!.citations.every((c) => c.url === url)).toBe(true)
  })

  it("cites the review and its actual resolution, scoped to the reviewed file", () => {
    const question = inline(2, fields)
    const resolution = inline(3, "Applied in 24bc734.", 2)
    const { packet, validate } = review("Update journal handling.", resolution, question)
    expect(conflict(packet)).toBeNull()
    const candidate = validate(rules(packet))
    expect(candidate).toMatchObject({
      choice: "Keep the journal marker.",
      reason: "A timeout can hide a committed row.",
      appliesTo: [journal],
    })
    expect(new Set(candidate!.citations.map((c) => c.url))).toEqual(
      new Set([question.url, resolution.url])
    )
  })

  it("holds a decision dropped before merge despite an explicit earlier rationale", () => {
    const { packet } = review(
      "We kept the marker because a timeout can hide a committed row.",
      inline(2, "We dropped this change before merging.")
    )
    expect(conflict(packet)).toBeTruthy()
  })

  it("does not use a deferral as confirmation of an inline suggestion", () => {
    const { packet, accepted } = review(
      "Update journal handling.",
      inline(2, fields),
      inline(3, "We decided to defer this until the next release.", 2)
    )
    expect(accepted(rules(packet))).toBeNull()
  })
})

describe("quoted words must support the claimed relationship", () => {
  it.each([
    [
      "We did not disable retries because transient reads still need to recover.",
      "disable retries",
      "transient reads still need to recover.",
    ],
    [
      "We kept the journal marker. Tests passed.",
      "We kept the journal marker.",
      "Tests passed.",
    ],
  ])("blocks a misleading extraction from %s", (body, choice, reason) => {
    const { accepted } = review(body)
    expect(
      accepted({
        title: choice,
        choice,
        reason,
        citations: [choice, reason].map((excerpt) => ({ evidenceId: "pr:1", excerpt })),
      })
    ).toBeNull()
  })

  it.each([
    ["accepts a confirmed thread", true],
    ["rejects an unrelated explanation and resolution", false],
  ] as const)("%s", (_name, related) => {
    const choice = inline(2, "We kept the operation ID.")
    const reason = related
      ? inline(3, "Otherwise a retry can append the same row twice.", 2)
      : inline(3, "The default locale changes date parsing.", undefined, locale)
    const confirmation = related
      ? inline(4, "Applied in 24bc734.", 2)
      : inline(4, "Fixed in 24bc734.", 3, locale)
    const { accepted } = review("Handle journal updates.", choice, reason, confirmation)
    const result = accepted({
      title: choice.text,
      choice: choice.text,
      reason: reason.text,
      citations: [choice, reason, confirmation].map((e) => ({
        evidenceId: e.id,
        excerpt: e.text,
      })),
    })
    if (related)
      expect(result).toMatchObject({
        choice: choice.text,
        reason: reason.text,
        appliesTo: [journal],
      })
    else expect(result).toBeNull()
  })
})
