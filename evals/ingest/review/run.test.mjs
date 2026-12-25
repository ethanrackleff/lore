import { expect, test } from "vitest"
import { allowance, balance, cost } from "./run.mjs"
import { jobs } from "./plan.mjs"
const c = {
  repo: "click",
  id: "click-1",
  before: "BEFORE",
  after: "AFTER",
  file: "src/click/core.py",
  problem: "REPORT",
  notes: ["DECISION"],
  prior: 20,
  diff: "SOLUTION",
}
test("check requests are independent of withheld fields and balance the two contexts", () => {
  const checks = jobs(c, "check")
  expect(checks).toHaveLength(6)
  expect(checks).toEqual(
    jobs({ ...c, diff: "redacted", after: "hidden", prior: 88 }, "check")
  )
  for (const { id, body } of checks) {
    expect(body.input).toContain("BEFORE")
    expect(body.input.includes("DECISION")).toBe(id.includes("/history/"))
    expect(body.store).toBe(false)
    expect(body.tools).toEqual([])
  }
  const review = jobs(c, "review", [{ key: "opaque", diff: "candidate" }])
  expect(review).toHaveLength(6)
  for (const { body } of review) {
    expect(body.input).toContain("candidate")
    expect(body.input).not.toMatch(/opaque|AFTER|SOLUTION/)
  }
})
test("a reservation survives a failed call and only validated usage can settle it", () => {
  const reserve = allowance(jobs(c, "check")[0].body)
  const events = [
    { seq: 1, reserve },
    { seq: 2, reserve },
  ]
  expect(balance(events).remaining).toBe(25000000 - 2 * reserve)
  const row = { seq: 1, input: 700, output: 100, usdMicros: cost(700, 100) }
  expect(balance([...events, row])).toEqual({
    charged: 3250,
    remaining: 25000000 - 3250 - reserve,
    held: reserve,
    pending: 1,
  })
  expect(() => balance([...events, row, row])).toThrow()
  expect(() => balance([...events, { ...row, usdMicros: 0 }])).toThrow()
  expect(() => cost(0, 1)).toThrow()
  expect(() => allowance({ ...jobs(c, "check")[0].body, model: "other" })).toThrow()
})
