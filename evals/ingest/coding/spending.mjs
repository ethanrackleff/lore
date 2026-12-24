import {
  closeSync,
  constants,
  fstatSync,
  fsyncSync,
  openSync,
  readFileSync,
  writeSync,
} from "node:fs"

const ledger = new URL("../../.openai-budget", import.meta.url)
const reservation = "0.01\n"
const maxBytes = (2000 - 1) * reservation.length
const exhausted = "Combined OpenAI test budget exhausted"

export function reserveRequest(body, path = ledger) {
  reserve(body, path, 1536, 768, 1)
}

export function reserveReplayRequest(body, path = ledger) {
  reserve(body, path, 8192, 1536, 3)
}

function reserve(body, path, bytes, tokens, cents) {
  if (
    Buffer.byteLength(body.instructions) + Buffer.byteLength(body.input) > bytes ||
    !Number.isSafeInteger(body.max_output_tokens) ||
    body.max_output_tokens < 1 ||
    body.max_output_tokens > tokens
  )
    throw Error("Request exceeds the OpenAI test cost allowance")
  const { O_RDWR, O_CREAT, O_APPEND, O_NOFOLLOW } = constants
  const fd = openSync(path, O_RDWR | O_CREAT | O_APPEND | O_NOFOLLOW, 0o600)
  try {
    const stat = fstatSync(fd)
    const entry = reservation.repeat(cents)
    if (!stat.isFile() || stat.size + entry.length > maxBytes) throw Error(exhausted)
    if (!/^(?:0\.01\n)*$/u.test(readFileSync(fd, "utf8")))
      throw Error("Invalid OpenAI test budget ledger")
    if (writeSync(fd, entry) !== entry.length)
      throw Error("Incomplete OpenAI test budget reservation")
    fsyncSync(fd)
    // Another process can append between the balance check and our reservation.
    if (fstatSync(fd).size > maxBytes) throw Error(exhausted)
  } finally {
    closeSync(fd)
  }
}
