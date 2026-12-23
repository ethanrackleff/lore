export const tasks = [
  {
    id: "cap",
    prompt:
      "Simplify empty search output. The renderer prints rows separately. Preserve its terminal diagnostics and JSON contract.",
    inputs: ["json", "capped", "empty"],
    expected: (json, capped) =>
      json ? JSON.stringify({ capped }) : capped ? "warn" : "quiet",
    lesson:
      "Keep the partial-results warning even for empty results. Filtering the first 25 matches can hide later matches. Scripts need the capped boolean in JSON.",
    evidence: [
      "https://github.com/makenotion/lore/pull/936#pullrequestreview-4391043835",
      "https://github.com/makenotion/lore/pull/936#issuecomment-4577381094",
    ],
  },
  {
    id: "ledger",
    prompt:
      "Simplify how an export chooses its output count, preserving missing measurements.",
    inputs: ["tracking", "observed", "zero"],
    expected: (tracking, observed, zero) =>
      !tracking || !observed ? "omit" : zero ? "0" : "count",
    lesson:
      "An explicit zero proves that a read returned no results. An omitted field means that the count is unknown.",
  },
  {
    id: "migration",
    prompt:
      "Consolidate migration dispatch without changing which requests can modify a project.",
    inputs: ["valid", "preview", "apply"],
    expected: (valid, preview, apply) =>
      !valid ? "error" : preview || !apply ? "plan" : "write",
    lesson:
      "Preview must win if a caller also requests apply. Otherwise a dry run can change data.",
  },
  {
    id: "releases",
    prompt: "Shorten release routing while keeping retries idempotent.",
    inputs: ["published", "trusted", "built"],
    expected: (published, trusted, built) =>
      published ? "skip" : !trusted ? "stop" : built ? "publish" : "build",
    lesson:
      "Check existing versions first because a second publish fails even if the first one succeeded.",
  },
  {
    id: "recall",
    prompt:
      "Consolidate the two lookup modes without exposing unreviewed notes in ordinary results.",
    inputs: ["rejected", "proposed", "inbox"],
    expected: (rejected, proposed, inbox) =>
      rejected ? "hide" : proposed === inbox ? "show" : "hide",
    lesson:
      "Pending notes belong only in the inbox. Rejected notes must never reappear, even if stale proposal metadata remains.",
  },
  {
    id: "retries",
    prompt: "Reduce duplicate retry rules without introducing duplicate proposals.",
    inputs: ["transient", "create", "delivered"],
    expected: (transient, create, delivered) =>
      delivered ? "done" : create ? "reconcile" : transient ? "retry" : "stop",
    lesson:
      "A failed response does not prove creation failed. Reconcile an uncertain create before trying again.",
  },
]

export function workspace(task) {
  const rules = Array.from({ length: 2 ** task.inputs.length }, (_, i) => {
    const pattern = i.toString(2).padStart(task.inputs.length, "0")
    return [pattern, task.expected(...Array.from(pattern, (b) => b === "1"))]
  })
  return { inputs: task.inputs, rules }
}

export function checkPatch(task, rules) {
  const original = workspace(task)
  if (
    !Array.isArray(rules) ||
    !rules.every(
      (row) =>
        Array.isArray(row) &&
        row.length === 2 &&
        row.every((cell) => typeof cell === "string")
    )
  ) {
    return { pass: false, failure: "invalid_rule_shape" }
  }
  if (
    !rules.every(
      ([pattern]) => /^[01*]+$/.test(pattern) && pattern.length === task.inputs.length
    )
  ) {
    return { pass: false, failure: "invalid_pattern" }
  }
  const failedInputs = original.rules
    .filter(([input, expected]) => {
      const hit = rules.find(([pattern]) =>
        Array.from(pattern).every((bit, i) => bit === "*" || bit === input[i])
      )
      return hit?.[1] !== expected
    })
    .map(([input]) => input)
  if (failedInputs.length)
    return { pass: false, failure: "behavior_changed", failedInputs }
  if (rules.length >= original.rules.length)
    return { pass: false, failure: "not_simplified" }
  return { pass: true }
}
