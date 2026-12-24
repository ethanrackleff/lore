import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { decisions, selectHistory, verifyVault } from "./vault.mjs"

const { cases, decisions: added } = JSON.parse(
  readFileSync(new URL("study.json", import.meta.url), "utf8")
)
const snapshot = JSON.parse(readFileSync(process.argv[2], "utf8"))
const inventory = verifyVault(snapshot, cases, [...decisions, ...added])
const reversed = Object.fromEntries(
  Object.entries(snapshot.hits).map(([key, rows]) => [key, [...rows].reverse()])
)
const results = cases.map((c) => {
  const trace = snapshot.trace.find((t) => t.issue === c.issue)
  const eligible = new Map(
    [...inventory]
      .filter(([, d]) => trace.eligible.includes(d.pr))
      .map(([id, d]) => [id, d.pr])
  )
  assert.deepEqual(selectHistory(c, snapshot.hits, eligible).trace, trace)
  const alternate = selectHistory(c, reversed, eligible).trace
  return {
    issue: c.issue,
    intended: c.prior,
    original: trace.selected,
    reversed: alternate.selected,
  }
})
console.log(
  JSON.stringify(
    {
      originalMatches: results.filter((r) => r.original === r.intended).length,
      reversedMatches: results.filter((r) => r.reversed === r.intended).length,
      changes: results.filter((r) => r.original !== r.reversed),
    },
    null,
    2
  )
)
