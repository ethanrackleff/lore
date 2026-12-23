import { isDeepStrictEqual } from "node:util"
import { audit } from "./audit.mjs"
import { session, summarize } from "./run.mjs"
import { tasks, withExample } from "./tasks.mjs"
import { fixtureSearch } from "./search.mjs"

export async function retry(report, agent, onRow = () => {}) {
  audit(report)
  if (!isDeepStrictEqual(report.model, agent.identity)) throw Error("Model changed")
  const cases = report.example ? withExample() : tasks
  const search = fixtureSearch(cases)
  const rows = []
  for (const previous of report.rows) {
    if (!previous.error) {
      rows.push(previous)
      continue
    }
    const task = cases.find((t) => t.id === previous.task)
    const row = await session({
      task,
      arm: previous.condition,
      agent,
      search,
      distractor: cases.find((t) => t.id === task.distractor),
    })
    rows.push(row)
    onRow(row)
  }
  const result = { ...report, rows, summary: summarize(rows) }
  audit(result)
  return result
}
