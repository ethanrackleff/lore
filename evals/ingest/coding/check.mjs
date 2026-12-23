import ts from "typescript"

const binary = new Map([
  ["===", (a, b) => a === b],
  ["!==", (a, b) => a !== b],
  ["==", (a, b) => a == b],
  ["!=", (a, b) => a != b],
  ["<", (a, b) => a < b],
  ["<=", (a, b) => a <= b],
  [">", (a, b) => a > b],
  [">=", (a, b) => a >= b],
  ["+", (a, b) => numeric(a) + numeric(b)],
  ["-", (a, b) => numeric(a) - numeric(b)],
  ["*", (a, b) => numeric(a) * numeric(b)],
  ["/", (a, b) => numeric(a) / numeric(b)],
  ["%", (a, b) => numeric(a) % numeric(b)],
])

function requireValid(condition, failure = "unsupported") {
  if (!condition) throw new Error(failure)
}

function numeric(value) {
  requireValid(typeof value === "number")
  return value
}

function primitive(value) {
  return (
    value === null ||
    typeof value === "boolean" ||
    Number.isFinite(value) ||
    (typeof value === "string" && value.length <= 4096)
  )
}

function parse(text, expression = false) {
  requireValid(typeof text === "string" && text.length <= 4096)
  const scanner = ts.createScanner(
    ts.ScriptTarget.ES2022,
    false,
    ts.LanguageVariant.Standard,
    text
  )
  for (
    let token = scanner.scan();
    token !== ts.SyntaxKind.EndOfFileToken;
    token = scanner.scan()
  ) {
    requireValid(
      token !== ts.SyntaxKind.SingleLineCommentTrivia &&
        token !== ts.SyntaxKind.MultiLineCommentTrivia
    )
  }
  const file = ts.createSourceFile(
    "task.js",
    expression ? "(" + text + ")" : text,
    ts.ScriptTarget.ES2022,
    true,
    ts.ScriptKind.JS
  )
  requireValid(!file.parseDiagnostics.length && file.statements.length === 1, "syntax")
  const statement = file.statements[0]
  if (!expression) return statement
  requireValid(
    ts.isExpressionStatement(statement) &&
      ts.isParenthesizedExpression(statement.expression),
    "syntax"
  )
  return statement.expression.expression
}

function readStart(text) {
  const fn = parse(text)
  requireValid(
    ts.isFunctionDeclaration(fn) &&
      fn.name &&
      fn.body &&
      !fn.modifiers &&
      !fn.asteriskToken &&
      !fn.typeParameters &&
      !fn.type &&
      fn.parameters.length <= 32 &&
      fn.body.statements.length === 1
  )
  const result = fn.body.statements[0]
  requireValid(ts.isReturnStatement(result) && result.expression)
  const params = fn.parameters.map((p) => {
    requireValid(
      ts.isIdentifier(p.name) &&
        !p.initializer &&
        !p.type &&
        !p.questionToken &&
        !p.dotDotDotToken &&
        !p.modifiers &&
        !["eval", "arguments", "undefined", "NaN", "Infinity"].includes(p.name.text)
    )
    return p.name.text
  })
  requireValid(new Set(params).size === params.length)
  return { params, expr: result.expression }
}

function interpreter(root, params) {
  let count = 0
  function visit(node, depth = 0) {
    requireValid(depth <= 40 && ++count <= 256)
    const child = (n) => visit(n, depth + 1)
    if (ts.isParenthesizedExpression(node)) return child(node.expression)
    if (ts.isIdentifier(node)) {
      const index = params.indexOf(node.text)
      requireValid(index >= 0)
      return (args) => args[index]
    }
    if (ts.isStringLiteral(node)) return () => node.text
    if (ts.isNumericLiteral(node)) {
      const value = Number(node.text)
      requireValid(Number.isFinite(value))
      return () => value
    }
    if (node.kind === ts.SyntaxKind.TrueKeyword) return () => true
    if (node.kind === ts.SyntaxKind.FalseKeyword) return () => false
    if (node.kind === ts.SyntaxKind.NullKeyword) return () => null
    if (ts.isConditionalExpression(node)) {
      const test = child(node.condition),
        yes = child(node.whenTrue),
        no = child(node.whenFalse)
      return (args) => (test(args) ? yes(args) : no(args))
    }
    if (ts.isPrefixUnaryExpression(node)) {
      const value = child(node.operand)
      if (node.operator === ts.SyntaxKind.ExclamationToken) return (args) => !value(args)
      if (node.operator === ts.SyntaxKind.PlusToken) return (args) => numeric(value(args))
      if (node.operator === ts.SyntaxKind.MinusToken)
        return (args) => -numeric(value(args))
    }
    requireValid(ts.isBinaryExpression(node))
    const op = node.operatorToken.getText()
    for (const side of [node.left, node.right]) {
      if (!ts.isBinaryExpression(side)) continue
      const inner = side.operatorToken.getText()
      requireValid(
        !(op === "??" && ["||", "&&"].includes(inner)) &&
          !(inner === "??" && ["||", "&&"].includes(op)),
        "syntax"
      )
    }
    const left = child(node.left),
      right = child(node.right)
    if (op === "&&") return (args) => left(args) && right(args)
    if (op === "||") return (args) => left(args) || right(args)
    if (op === "??") return (args) => left(args) ?? right(args)
    const operation = binary.get(op)
    requireValid(operation)
    return (args) => operation(left(args), right(args))
  }
  return visit(root)
}

export function check(task, expression) {
  const passed = new Set()
  const tests = task?.tests
  const failed = []
  try {
    const { params, expr } = readStart(task.start)
    const start = interpreter(expr, params)
    requireValid(Array.isArray(tests) && tests.length > 0 && tests.length <= 512)
    for (const [i, test] of tests.entries()) {
      requireValid(Array.isArray(test) && test.length === 2)
      const [args, expected] = test
      requireValid(
        Array.isArray(args) &&
          args.length === params.length &&
          Array.from(args).every(primitive) &&
          primitive(expected)
      )
      if (start(args) === expected) passed.add(i)
    }
    const run = interpreter(parse(expression, true), params)
    for (const [i, [args, expected]] of tests.entries()) {
      if (run(args) !== expected) failed.push(i)
    }
  } catch (error) {
    const indices =
      Array.isArray(tests) && tests.length <= 512 ? Array.from(tests.keys()) : []
    return {
      pass: false,
      failure: error.message === "syntax" ? "syntax" : "unsupported",
      failed: indices,
      regressions: [...passed],
    }
  }
  return {
    pass: !failed.length,
    failure: failed.length ? "wrong_result" : null,
    failed,
    regressions: failed.filter((i) => passed.has(i)),
  }
}
