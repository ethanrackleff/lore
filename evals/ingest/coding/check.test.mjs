import { describe, expect, it } from "vitest"
import { check } from "./check.mjs"
import { pilot } from "./pilot.mjs"

const sample = {
  start: "function count(flag, n) { return flag ? n : 0; }",
  tests: [
    [[false, 1], 0],
    [[true, 1], 2],
    [[true, 2], 2],
  ],
}
const success = { pass: true, failure: null, failed: [], regressions: [] }

describe("coding expression checker", () => {
  it("passes all pilot references and detects each original bug", () => {
    for (const task of pilot) {
      expect(check(task, task.reference), task.id).toEqual(success)
      const original = task.start.match(/return\s+(.+);/)[1]
      expect(check(task, original), task.id).toMatchObject({
        pass: false,
        failure: "wrong_result",
        regressions: [],
      })
    }
  })

  it("distinguishes regressions from unresolved failures", () => {
    expect(check(sample, "0")).toEqual({
      pass: false,
      failure: "wrong_result",
      failed: [1, 2],
      regressions: [2],
    })
    expect(check(sample, "flag ? 2 : 0")).toEqual(success)
    expect(check(sample, "2")).toEqual({
      pass: false,
      failure: "wrong_result",
      failed: [0],
      regressions: [0],
    })
  })

  it("uses JS precedence and short-circuiting while preserving primitive results", () => {
    const expression = "x === null ? 'none' : !x ? x : (+x * 3 - 1) / 2 % 4 + -1"
    const task = {
      start: "function value(x) { return null; }",
      tests: [
        [[null], "none"],
        [[0], 0],
        [[false], false],
        [[3], -1],
        [[5], 2],
      ],
    }
    expect(check(task, expression)).toEqual(success)
    expect(
      check(
        {
          ...task,
          tests: [
            [[null], 4],
            [[0], 0],
            [[false], false],
            [[5], 5],
          ],
        },
        "x ?? 4"
      )
    ).toEqual(success)
    expect(
      check(
        {
          ...task,
          tests: [
            [[null], false],
            [[5], true],
            [[2], false],
          ],
        },
        "x != null && (x >= 5 || x < 0)"
      )
    ).toEqual(success)
    expect(
      check(
        {
          ...task,
          tests: [
            [["a"], "/* literal */"],
            [["b"], null],
          ],
        },
        "x == 'a' && x !== 'b' ? '/* literal */' : null"
      )
    ).toEqual(success)
  })

  it("rejects statements, broken grouping and grammar errors", () => {
    for (const input of [
      "",
      "return 2;",
      "n +",
      "n); 2; (n",
      "n) || (true",
      "flag ?? n || 2",
      "flag && n ?? 2",
    ]) {
      expect(check(sample, input), input).toEqual({
        pass: false,
        failure: "syntax",
        failed: [0, 1, 2],
        regressions: [0, 2],
      })
    }
  })

  it("rejects references, side effects, non-primitive values and unsupported operations in every branch", () => {
    for (const input of [
      "globalThis",
      "undefined",
      "this",
      "x",
      "n.x",
      "n?.x",
      "n['x']",
      "n()",
      "new Date()",
      "n++",
      "--n",
      "flag = true",
      "n += 3",
      "n, 0",
      "2 ** 3",
      "n & 1",
      "typeof n",
      "n as number",
      "flag ? 1 : unknown()",
      "false && n.x",
      "true || sideEffect()",
      "[n]",
      "({ n })",
      "(() => 2)()",
      "null + 'abc'",
      "1n",
      "/* hidden */ n",
      "n // trailing\n",
      "1e9999",
    ]) {
      expect(check(sample, input), input).toMatchObject({
        pass: false,
        failure: "unsupported",
      })
    }
  })

  it("requires a plain, single-return starting function and primitive test values", () => {
    for (const start of [
      "async function f(x) {return x;}",
      "function f(x,x){return x;}",
      "function f(x=1){return x;}",
      "function f(...x){return x;}",
      "function f({x}){return x;}",
      "function f(x){x++; return x;}",
      "function f(x){return x;} f(1);",
      "function f(x){return x.y;}",
    ]) {
      expect(check({ ...sample, start }, "1").pass, start).toBe(false)
    }
    for (const value of [undefined, {}, [], () => 1, Number.NaN, Infinity]) {
      expect(check({ ...sample, tests: [[[true, value], 0]] }, "0").failure).toBe(
        "unsupported"
      )
    }
    expect(check({ ...sample, tests: [] }, "1").pass).toBe(false)
  })

  it("bounds length, nesting, node count and case count", () => {
    for (const expression of [
      "n".repeat(4097),
      "!".repeat(100) + "n",
      Array.from({ length: 130 }, () => "1").join(" + "),
    ]) {
      expect(check(sample, expression).failure).toBe("unsupported")
    }
    expect(
      check({ ...sample, tests: Array(513).fill(sample.tests[0]) }, "0").failure
    ).toBe("unsupported")
  })
})
