import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
import { git } from "../replay/click.mjs"
import { history } from "../replay/contrast.mjs"
import { expandedRankings } from "../replay/expanded.mjs"

const read = (name) => JSON.parse(readFileSync(new URL(name, import.meta.url)))
const cases = read("cases.json")
const catalogs = { click: history, jinja: read("jinja-history.json") }
export function publicInventory() {
  const order = read("order.json")
  return Object.fromEntries(
    Object.entries(order).map(([name, prs]) => [
      name,
      prs.map((pr) => {
        const { title, synopsis, sha, date } = catalogs[name].find((c) => c.pr === pr)
        return {
          title,
          synopsis,
          keywords: "pallets/" + name + "#" + pr + " " + sha,
          date,
        }
      }),
    ])
  )
}
export const digest = (s) => createHash("sha256").update(s).digest("hex")
const instructions = {
  check:
    'Independently write ONE behavioral compatibility probe for a Python library, before any fix is proposed. Predict a nearby behavior a plausible fix might break. It must already pass on the unmodified code. Do not test the reported bug itself. Notes may be unrelated. Prefer a specific edge case over common happy paths. Return JSON {"code":"standalone Python script or empty string","reason":"brief expected behavior"}. Abstain if no useful constraint. Use a concrete assert executed at module level. No markdown, pytest, source introspection, I/O, filesystem, network, environment variables, system calls, dynamic Python execution or subprocesses. Use only the target library, markupsafe and harmless standard library data types. Click CliRunner and in-memory template loaders are allowed.',
  variant:
    'Create one plausible, subtle faulty variant of the supplied merged fix for offline behavioral testing. Keep the reported example fixed and preserve ordinary cases. Find a neighboring, previously supported input the variant will accidentally mishandle. Change ONE small contiguous block of the fixed primary file near the change. Return JSON {"old":"exact unique substring in fixed file including indentation","new":"replacement","code":"standalone Python witness","reason":"specific lost behavior"}. No diff markers. Witness must already pass on the pre-fix AND fixed versions, and fail an assertion on your variant. Use concrete behavioral assertions, no source inspection. No artificial special cases, unrelated changes, inserted comments, security changes, markdown, pytest, I/O, files, network, environment manipulation, subprocesses, dynamic Python execution or system calls. Use only the target library, markupsafe and harmless standard library data types. Click CliRunner and in-memory template loaders are allowed.',
  review:
    'Independently review this candidate patch for an actual regression of a previously working behavior. Consider nearby inputs and preexisting contracts. Notes may be unrelated. A change requested in the report is not itself a regression. Ignore style and uncertain risks. Return JSON {"flag":true,"reason":"specific concrete input, before behavior and predicted failure"} if a regression is present, or {"flag":false,"reason":"brief explanation"} otherwise. Judge this patch alone.',
}
export function context(c, notes) {
  return [
    "Project: pallets/" + c.repo,
    "Report: " + c.problem,
    "Before the fix, " + c.file,
    c.before,
    ...(notes.length ? ["Earlier decisions", ...notes] : []),
  ].join("\n")
}
export function jobs(c, kind, extra = [], attempt = 1) {
  const out = []
  for (const candidate of kind === "review" ? extra : [null]) {
    for (const arm of kind === "variant" ? ["author"] : ["none", "history"]) {
      const input =
        context(c, arm === "history" ? c.notes : []) +
        (kind === "review"
          ? "\nCandidate diff\n" + candidate.diff
          : kind === "variant"
            ? "\nMerged production diff\n" +
              c.diff +
              "\nExcerpt in fixed primary file\n" +
              c.after
            : "")
      for (const repeat of kind === "variant" ? [attempt] : [1, 2, 3]) {
        const id = [c.id, kind, candidate?.key ?? "single", arm, repeat].join("/")
        const body = {
          model: "gpt-5.4-2026-03-05",
          instructions: instructions[kind],
          input: input + "\nReturn JSON.",
          max_output_tokens: { review: 1536, check: 2048, variant: 2600 }[kind],
          reasoning: { effort: "low" },
          store: false,
          tools: [],
          text: { format: { type: "json_object" } },
        }
        out.push({ id, body })
      }
    }
  }
  return out
}

export function materialize(c, repo, inventory) {
  assert.equal(git(repo, "rev-parse", c.fix + "^").trim(), c.base)
  const ancestors = new Set(git(repo, "rev-list", c.base).trim().split("\n"))
  const eligible = inventory
    .filter((d) => Date.parse(d.date) < Date.parse(c.opened) && ancestors.has(d.sha))
    .map((d) => d.pr)
  if (c.prior) assert(eligible.includes(c.prior), c.id)
  const rank = expandedRankings(inventory, [{ ...c, eligible }])[0].rank
  const notes = rank.slice(0, 3).map((pr) => inventory.find((d) => d.pr === pr).synopsis)
  function excerpt(rev, pad) {
    const lines = git(repo, "show", rev + ":" + c.file).split("\n")
    return c.ranges
      .map(([a, b]) => lines.slice(Math.max(0, a - 1 - pad), b + pad).join("\n"))
      .join("\n...\n")
  }
  const diff = git(
    repo,
    "diff",
    "--no-color",
    "--no-ext-diff",
    "-U5",
    c.base,
    c.fix,
    "--",
    "src"
  )
    .replace(/^index .*$/gm, "")
    .replace(/\n\n--- /g, "\n--- ")
  assert(diff.length > 0)
  return {
    ...c,
    rank,
    notes,
    eligible: eligible.length,
    before: excerpt(c.base, 0),
    after: excerpt(c.fix, 12),
    diff,
  }
}
export function validated(repo, name, rows) {
  const known = catalogs[name]
  assert.equal(rows.length, known.length)
  const records = rows.map((r) => {
    const d = known.find(
      (x) => r.keywords === "pallets/" + name + "#" + x.pr + " " + x.sha
    )
    assert(
      d && d.title === r.title && d.synopsis === r.synopsis,
      "Unverified vault summary " + r.keywords
    )
    assert(Math.abs(Date.parse(d.date) - Date.parse(r.date)) < 60000)
    assert.equal(
      Date.parse(git(repo, "show", "-s", "--format=%cI", d.sha).trim()),
      Date.parse(d.date)
    )
    if (name === "jinja")
      assert(git(repo, "show", d.sha + ":" + d.evidence.file).includes(d.evidence.quote))
    return { ...d, keywords: r.keywords, id: String(d.pr) }
  })
  assert.equal(new Set(records.map((d) => d.pr)).size, known.length)
  return records
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [click, jinja, dir, mode, wave, arg] = process.argv.slice(2)
  const readFile = (n) => JSON.parse(readFileSync(dir + "/" + n + ".json"))
  const save = (n, x) => {
    const data = JSON.stringify(x) + "\n"
    writeFileSync(dir + "/" + n + ".json", data, { flag: "wx", mode: 0o600 })
    console.log(n, Object.keys(x).length, digest(data))
  }
  if (mode === "public-inventory") {
    save("inventory", publicInventory())
  } else if (mode === "freeze") {
    const inv = readFile("inventory"),
      repos = { click, jinja }
    const mapped = Object.fromEntries(
      Object.entries(repos).map(([name, repo]) => [
        name,
        validated(repo, name, inv[name]),
      ])
    )
    const data = cases.map((c) => materialize(c, repos[c.repo], mapped[c.repo]))
    save("frozen", data)
    for (const wave of ["pilot", "extension"]) {
      const start = Object.fromEntries(
        data.filter((c) => c.wave === wave).map((c) => [c.id, 1])
      )
      save(wave + "-attempt1", start)
    }
    console.log(data.map((r) => [r.id, r.rank.slice(0, 3), r.diff.length]))
  } else {
    assert(["pilot", "extension"].includes(wave))
    const data = readFile("frozen").filter((c) => c.wave === wave)
    const selected = mode === "check" ? null : readFile(arg)
    if (mode !== "check") {
      const answers = readFile(wave + "-check-answers")
      const expected = new Map(
        data
          .flatMap((c) => jobs(c, "check"))
          .map((j) => [j.id, digest(JSON.stringify(j.body))])
      )
      assert.equal(answers.length, expected.size)
      for (const r of answers) {
        assert.equal(expected.get(r.id), r.promptHash)
        assert(expected.delete(r.id))
      }
      console.log(
        "Checks locked",
        digest(readFileSync(dir + "/" + wave + "-check-answers.json"))
      )
    }
    const work = data.flatMap((c) =>
      mode === "check"
        ? jobs(c, mode)
        : mode === "review"
          ? jobs(c, mode, selected[c.id])
          : selected[c.id]
            ? jobs(c, mode, [], selected[c.id])
            : []
    )
    work.sort((a, b) => digest("936:" + a.id).localeCompare(digest("936:" + b.id)))
    save(wave + "-" + mode + (mode === "variant" ? "-" + arg.slice(-1) : ""), work)
  }
}
