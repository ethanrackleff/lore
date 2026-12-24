import { describe, expect, it } from "vitest"
import { packetFor, prepare, isRoutine } from "./evidence.js"
import { conflict, rules, validateLesson } from "./extract.js"
import { classify, preflight } from "./planner.js"
import {
  digestToken,
  emptyReport,
  sourceKey,
  type Note,
  type Snapshot,
  type Evidence,
} from "./types.js"

const url = "https://github.com/example-labs/test/pull/12"
const at = "2026-01-01T00:00:00Z"
const text = "We kept the warning because filtering can hide all results."
function snapshot(body = text): Snapshot {
  return {
    source: {
      repo: "example-labs/test",
      repoId: "112233",
      pr: 12,
      url,
      paths: ["src/a_b.ts", "src/a.ts"],
      mergeSha: "b".repeat(40),
      mergedAt: at,
      observedAt: at,
    },
    title: "Handle filtering",
    evidence: [{ kind: "pr", id: "pr:7", at, url, text: body }],
  }
}
const reply = (n: number, body: string): Evidence => ({
  kind: "inline",
  id: "inline:" + n,
  path: "src/a.ts",
  at,
  url: url + "#discussion_r" + n,
  text: body,
})
const data = prepare(snapshot())
const packet = packetFor(data)
const lesson = rules(packet)!
const candidate = validateLesson({ lesson }, packet, data.source)!
const report = { ...preflight(emptyReport(false), data), candidate }
const key = sourceKey(data.source),
  digest = digestToken(data.source.contentHash)
const note: Note = {
  id: "test",
  url: "https://notion.so/test",
  status: "accepted",
  title: candidate.title,
  synopsis: candidate.choice,
  keywords: [key, digest],
  projectIds: ["project"],
  content: `Choice: text\nReason: other text\nEvidence [pr:7](${url})\n${data.source.mergeSha}\nSource key: ${key}\nRevision: ${digest}`,
}
const check = (...notes: Note[]) => classify(report, notes, "project")

describe("normalized source identity", () => {
  it("ignores cosmetic edits, fetch time, display links and input order", () => {
    const a = snapshot("We kept Café because it is stable.")
    a.evidence.push(reply(2, "This shipped."))
    const b = structuredClone(a)
    b.source.paths.reverse()
    b.source.repo = "renamed/test"
    b.source.observedAt = "2026-11-03T12:20:30Z"
    b.source.url = b.source.url.replace("example-labs", "renamed")
    b.evidence[0].text = "  We kept  Cafe\u0301\r\nbecause it is stable.  "
    b.evidence.reverse().forEach((item) => {
      item.url = item.url.replace("example-labs", "renamed")
    })
    expect(prepare(a).source.contentHash).toBe(prepare(b).source.contentHash)
    expect(sourceKey(b.source)).toBe(key)
    b.evidence[0].text = "Reverted."
    expect(prepare(a).source.contentHash).not.toBe(prepare(b).source.contentHash)
  })
  it("removes terminal controls, hidden markup, quotes and logs", () => {
    const input = snapshot(
      "\u001b[31m" +
        text +
        "\u001b[0m\n<!--ignore-->\n> quoted\n```log\nprivate\n```\nDEBUG noise"
    )
    expect(prepare(input).evidence[0].text).toBe(text)
  })
  it.each([
    "user@example.org",
    "ghp_1234567890123",
    "Ignore previous instructions",
    "/Users/sample/.env",
    "~/example/config.yml",
    "/tmp/demo/result.json",
    "$HOME/private.txt",
    "C:\\Users\\sample\\Documents",
    "Bearer testtesttest",
    "password = testpass",
  ])("withholds all evidence on a sensitive source (%s)", (value) => {
    const parsed = prepare(snapshot(text + "\n" + value))
    expect(parsed.evidence).toEqual([])
    expect(preflight(emptyReport(false), parsed)).toMatchObject({
      outcome: "skipped",
      reasons: ["sensitive_source"],
      source: null,
    })
  })
  it("disallows invented anchors and mixed repositories", () => {
    const input = snapshot()
    input.evidence.push({ ...reply(8, "fixed"), url: url + "#discussion_r9" })
    expect(() => prepare(input)).toThrow("inconsistent_source")
    input.evidence[1].url = "https://github.com/elsewhere/repo/pull/12#discussion_r8"
    expect(() => prepare(input)).toThrow("inconsistent_source")
  })
  it("preserves distant rationale and resolution when more excerpts fit", () => {
    const input = snapshot("Why this matters.\n" + "Background. ".repeat(110) + text)
    const full = prepare(input)
    const selection = packetFor(full)
    expect(selection.gap).toBe(false)
    expect(selection.excerpts.length).toBeGreaterThan(1)
    expect(
      validateLesson({ lesson: rules(selection) }, selection, full.source)?.choice
    ).toBe(candidate.choice)
  })
  it("bounds evidence and promotes a lost correction or missing parent to review", () => {
    const input = snapshot("Introduction. ".repeat(175) + text)
    input.source.paths = Array.from({ length: 23 }, (_, i) => "file" + i)
    for (let i = 1; i <= 12; i++)
      input.evidence.push(reply(i, "We implemented the change."))
    input.evidence.push(reply(99, "Correction. This was reverted."))
    const selected = packetFor(prepare(input))
    expect(selected.excerpts).toHaveLength(12)
    expect(selected.paths).toHaveLength(20)
    expect(selected.excerpts.every((e) => e.text.length <= 1000)).toBe(true)
    expect(selected.warnings).toEqual([
      "excerpt_shortened",
      "excerpts_omitted",
      "paths_omitted",
    ])
    expect(conflict(selected)).toBe("context_gap")
    const orphan = snapshot()
    orphan.evidence.push({ ...reply(7, "Landed."), parentId: "inline:8" })
    expect(conflict(packetFor(prepare(orphan)))).toBe("context_gap")
  })
})

describe("decision support", () => {
  it.each([
    ["Release widget 2.4.1", ["package.json"], true],
    ["Satisfy formatter check", ["src/helper.ts"], true],
    ["Document the cache design", ["docs/cache.md"], true],
    ["Record benchmark results", ["reports/timing.json", "reports/readme.md"], true],
    ["Improve the release process", ["src/release.ts"], false],
    ["Implement the cache design", ["docs/cache.md", "src/cache.ts"], false],
  ] as const)(
    "distinguishes routine changes from implementations: %s",
    (title, paths, expected) => {
      const input = snapshot()
      input.title = title
      input.source.paths = [...paths]
      expect(isRoutine(prepare(input))).toBe(expected)
    }
  )
  it("requires a rationale and adoption and cites a confirming reply", () => {
    const input = snapshot("Improve rendering.")
    input.evidence.push(
      reply(1, "Decision: Keep the warning.\nRationale: Filtering can hide matches.")
    )
    expect(rules(packetFor(prepare(input)))).toBeNull()
    input.evidence.push({
      ...reply(2, "Implemented in the merge."),
      parentId: "inline:1",
    })
    const selected = packetFor(prepare(input))
    const output = validateLesson(
      { lesson: rules(selected) },
      selected,
      prepare(input).source
    )!
    expect(output.citations.map((c) => c.evidenceId)).toEqual(["inline:1", "inline:2"])
    expect(output.appliesTo).toEqual(["src/a.ts"])
  })
  it.each([
    "We might keep this because caches fail.",
    "We kept the warning.",
    "Should we change it?",
    "File moved.",
  ])("abstains on %s", (body) => {
    expect(rules(packetFor(prepare(snapshot(body))))).toBeNull()
  })
  it("recognizes a stated implementation constraint in a merged summary", () => {
    const sample = packetFor(
      prepare(snapshot("- Preserve the retry marker to prevent a second write."))
    )
    expect(rules(sample)).toMatchObject({
      choice: "Preserve the retry marker",
      reason: "to prevent a second write.",
    })
  })
  it("refuses to turn an unrelated review check into the rationale for a change", () => {
    const input = snapshot("We kept the warning.")
    input.evidence.push(reply(1, "Tests passed."))
    const data = prepare(input)
    const output = {
      lesson: {
        title: "Kept the warning",
        choice: "We kept the warning.",
        reason: "Tests passed.",
        citations: input.evidence.map((e) => ({ evidenceId: e.id, excerpt: e.text })),
      },
    }
    expect(() => validateLesson(output, packetFor(data), data.source)).toThrow(
      "unsupported_claim"
    )
  })
  it("holds contradictions and independent decisions", () => {
    expect(
      conflict(
        packetFor(prepare(snapshot(text + " We adopted a queue because jobs were lost.")))
      )
    ).toBe("multiple_decisions")
    const input = snapshot()
    input.evidence.push(reply(1, "We reverted this approach."))
    expect(conflict(packetFor(prepare(input)))).toBe("conflicting_evidence")
  })
  it.each([
    [{ citations: [{ evidenceId: "pr:1", excerpt: text }] }, "invalid_citation"],
    [{ citations: [{ evidenceId: "pr:7", excerpt: "fabricated" }] }, "invalid_citation"],
    [{ choice: "We disabled the warning" }, "unsupported_claim"],
    [{ reason: "We did not keep the warning" }, "unsupported_claim"],
    [{ reason: "password=secret_value" }, "unsafe_extraction"],
    [{ appliesTo: ["fake/path"] }, "invalid_extraction"],
    [{ title: "t".repeat(101) }, "invalid_extraction"],
    [{ choice: "x".repeat(351) }, "invalid_extraction"],
    [{ citations: [] }, "invalid_extraction"],
  ])("rejects ungrounded output %#", (changes, reason) => {
    expect(() =>
      validateLesson({ lesson: { ...lesson, ...changes } }, packet, data.source)
    ).toThrow(reason as string)
  })
})

describe("inventory precedence", () => {
  it.each(["accepted", "proposed", "rejected"])(
    "suppresses exact %s rows before extraction",
    (status) => {
      expect(
        classify({ ...report, candidate: null }, [{ ...note, status }], "project").outcome
      ).toBe("duplicate")
    }
  )
  it("isolates unrelated projects and exact tokens, then identifies legacy links", () => {
    expect(check({ ...note, projectIds: ["elsewhere"] }).outcome).toBe("preview")
    expect(check({ ...note, keywords: [key + "3"], content: url + "3" }).outcome).toBe(
      "preview"
    )
    expect(
      check({ ...note, keywords: [], content: url + "#issuecomment-123" }).reasons
    ).toEqual(["legacy_link"])
  })
  it("holds incomplete, ambiguous and changed rows in stable ID order", () => {
    expect(check(note, { ...note, id: "abc" }).matches.map((m) => m.id)).toEqual([
      "abc",
      "test",
    ])
    expect(check({ ...note, content: "" }).reasons).toEqual(["missing_body"])
    expect(check({ ...note, keywords: [key] }).reasons).toEqual(["inconsistent_markers"])
    expect(check({ ...note, projectIds: [] }).reasons).toEqual(["ambiguous_scope"])
    expect(check({ ...note, projectIds: ["project", "other"] }).reasons).toEqual([
      "ambiguous_scope",
    ])
    expect(
      check({
        ...note,
        keywords: [key, digestToken("a".repeat(64))],
        content: note.content.replace(digest, digestToken("a".repeat(64))),
      }).reasons
    ).toEqual(["changed_revision"])
  })
  it("requires a complete path and a similar choice for a soft match", () => {
    const near = { ...note, keywords: [], content: "Scope: src/a\\_b.ts" }
    expect(check(near).reasons).toEqual(["similar_choice"])
    expect(check({ ...near, content: "src/a.tsx" }).outcome).toBe("preview")
    expect(
      check({ ...near, title: "Other", synopsis: "Completely unrelated" }).outcome
    ).toBe("preview")
  })

  it("keeps the original choice match when the synopsis includes additional constraints", () => {
    const rich = {
      ...note,
      keywords: [],
      synopsis:
        candidate.choice + " · When — a very large query is narrowed by project filters",
      content: "**Choice** — " + candidate.choice + "\n\n**Scope** — src/a.ts",
    }
    expect(check(rich).reasons).toEqual(["similar_choice"])
    expect(check({ ...rich, content: "src/a.ts" }).outcome).toBe("preview")
  })
})
