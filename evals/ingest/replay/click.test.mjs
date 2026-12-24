import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { expect, it } from "vitest"
import { reserveReplayRequest, reserveRequest } from "../coding/spending.mjs"
import { cases, validateUsage } from "./click.mjs"

it("rejects invalid usage with the attempt ID and only numeric usage details", () => {
  const check = (output_tokens) =>
    validateUsage("42-1-lore", 1536, { input_tokens: 105, output_tokens })
  expect(check(1536)).toEqual({ input: 105, output: 1536 })
  expect(() => check(1537)).toThrow("42-1-lore (input 105, output 1537)")
  expect(() => check("sensitive response")).toThrow(
    "42-1-lore (input 105, output unknown)"
  )
  expect(() => check(0)).toThrow("output 0")
})

it("keeps issue reports, earlier decisions and fixes separate", () => {
  for (const c of cases) {
    expect(Date.parse(c.priorMerged)).toBeLessThan(Date.parse(c.opened))
    expect(Date.parse(c.opened)).toBeLessThan(Date.parse(c.merged))
    expect(new Set([c.memory, c.base, c.fix]).size).toBe(3)
    for (const sha of [c.memory, c.base, c.fix]) expect(sha).toMatch(/^[0-9a-f]{40}$/)
    expect(c.problem).not.toContain(String(c.pr))
    expect(c.problem).not.toContain(c.fix)
  }
})

it("charges the same ledger for small and large tasks and refuses a partial reservation", () => {
  const root = mkdtempSync(join(tmpdir(), "lore-replay-"))
  try {
    const file = join(root, "ledger")
    writeFileSync(file, "0.01\n".repeat(1993))
    const body = { instructions: "", input: "a".repeat(8192), max_output_tokens: 1536 }
    expect(() => reserveRequest(body, file)).toThrow("allowance")
    expect(() =>
      reserveReplayRequest({ ...body, input: body.input + "b" }, file)
    ).toThrow("allowance")
    expect(() =>
      reserveReplayRequest({ ...body, max_output_tokens: 1537 }, file)
    ).toThrow("allowance")
    reserveReplayRequest(body, file)
    reserveRequest({ ...body, input: "x", max_output_tokens: 768 }, file)
    expect(() => reserveReplayRequest(body, file)).toThrow("exhausted")
    expect(readFileSync(file, "utf8")).toBe("0.01\n".repeat(1997))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
