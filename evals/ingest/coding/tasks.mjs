import { history } from "./history.mjs"
import { recent } from "./recent.mjs"
import { check } from "./check.mjs"

const pairs = [
  ["search-warning", "review-window"],
  ["publish-replay", "wake-facts"],
  ["fact-cache", "blocker-label"],
  ["output-count", "entity-backfill"],
  ["relation-merge", "hybrid-pagination"],
  ["staging-host", "task-buckets"],
  ["locked-union", "trust-advisory"],
  ["tool-error", "date-intent"],
  ["review-filter", "invalidation-write"],
  ["title-tombstone", "fact-provenance"],
  ["query-scope", "task-reuse"],
  ["harm-drift", "as-of-recall"],
]

const distractors = new Map(
  pairs.flatMap(([a, b]) => [
    [a, b],
    [b, a],
  ])
)
export const tasks = [...recent, ...history].map((t) => ({
  ...t,
  distractor: distractors.get(t.id),
}))

export function withExample() {
  return tasks.map((task) => {
    const starter = task.start.match(/\breturn (.*); \}$/)?.[1]
    const result = check(task, starter)
    if (result.failure !== "wrong_result") throw Error("No reproduction for " + task.id)
    const [args, expected] = task.tests[result.failed[0]]
    return {
      ...task,
      prompt: `${task.prompt}\nWith positional arguments ${JSON.stringify(args)}, the function should return ${JSON.stringify(expected)}.`,
    }
  })
}
