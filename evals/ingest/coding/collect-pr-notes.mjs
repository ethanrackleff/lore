import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
import { readGithub } from "../../../src/ingest/github.ts"
import { prepare, isRoutine, packetFor } from "../../../src/core/ingest/evidence.ts"
import { conflict, rules, validateLesson } from "../../../src/core/ingest/extract.ts"
import { verifySources } from "./pr-comparison.mjs"

export function extractNote({ id, pr, commit }, snapshot) {
  const data = prepare(snapshot)
  const { source } = data
  assert.equal(source.repo, "makenotion/lore")
  assert.equal(source.pr, pr)
  assert.equal(source.mergeSha, commit)
  const base = { id, pr, commit, contentHash: source.contentHash }
  const skip = (reason) => ({ ...base, reason, candidate: null })
  if (data.unsafe) return skip("sensitive_source")
  if (isRoutine(data)) return skip("no_decision")
  const packet = packetFor(data)
  const hold = conflict(packet)
  if (hold) return skip(hold)
  const candidate = validateLesson({ lesson: rules(packet) }, packet, source)
  return candidate ? { ...base, reason: null, candidate } : skip("no_decision")
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const pins = JSON.parse(
    readFileSync(new URL("pr-sources.json", import.meta.url), "utf8")
  )
  const sources = []
  for (const pin of pins) {
    const snapshot = await readGithub("makenotion/lore", pin.pr)
    const row = extractNote(pin, snapshot)
    console.error(pin.id, pin.pr, row.reason ?? "preview")
    sources.push(row)
  }
  verifySources(sources)
  console.log(JSON.stringify(sources, null, 2))
}
