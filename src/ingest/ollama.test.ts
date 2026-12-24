import { describe, it, expect, vi } from "vitest"
import { ollama } from "./ollama.js"
import { prepare, packetFor } from "../core/ingest/evidence.js"
import { rules, validateLesson } from "../core/ingest/extract.js"
import { loadFixture } from "./fixture.js"

const source = prepare((await loadFixture("tests/fixtures/ingest/cap.json")).snapshot)
const packet = packetFor(source)
const lesson = rules(packet)
const status = { cloud: { disabled: true } }
const installed = { name: "local:latest", digest: "a".repeat(64) }
const tags = { models: [installed] }
const response = {
  done: true,
  message: {
    content: JSON.stringify({ choice: "a1", reason: "r1" }),
  },
}
function server(...bodies: unknown[]) {
  return vi.fn<typeof fetch>(async () => {
    const next = bodies.shift()
    if (next instanceof Error) throw next
    if (next instanceof Response) return next
    return Response.json(next)
  })
}
describe("local structured extraction", () => {
  it("sends only sanitized evidence and verified IDs to local Ollama", async () => {
    const request = server(status, tags, response)
    const { engine, output } = await ollama(packet, "local", request)
    expect(engine).toMatchObject({
      model: "local",
      name: "ollama",
      digest: installed.digest,
    })
    expect(validateLesson(output, packet, source.source)).toMatchObject({
      choice: lesson!.choice,
      reason: lesson!.reason,
      citations: [{ url: source.source.url }],
    })
    expect(request.mock.calls.map((c) => c[0])).toEqual(
      ["status", "tags", "chat"].map((path) => "http://127.0.0.1:11434/api/" + path)
    )
    for (const [, options] of request.mock.calls) {
      expect(options!.redirect).toBe("error")
      expect(options!.signal).toBe(request.mock.calls[0][1]!.signal)
    }
    const options = request.mock.calls[2][1]!
    expect(options.method).toBe("POST")
    const body = JSON.parse(String(options.body))
    expect(body).toMatchObject({
      options: { temperature: 0 },
      stream: false,
      truncate: false,
      model: installed.name,
      format: { type: "object", additionalProperties: false },
    })
    expect(body.tools).toBeUndefined()
    expect(body.messages[1].content).not.toContain(source.source.repo)
    expect(body.messages[1].content).not.toContain(source.source.paths[0])
    expect(body.messages[1].content).not.toContain("https://")
    expect(JSON.parse(body.messages[1].content).evidence[0]).toEqual({
      choiceId: "a1",
      reasonId: "r1",
      choice: lesson!.choice,
      reason: lesson!.reason,
      source: ["pr:42"],
    })
  })
  it("honors abstention even with an explicit rule match", async () => {
    const request = server(status, tags, {
      done: true,
      message: { content: JSON.stringify({ choice: "none", reason: "none" }) },
    })
    expect((await ollama(packet, "local", request)).output).toEqual({ lesson: null })
  })
  it("attaches the same cited context after local selection and rule selection", async () => {
    const input = prepare(
      (await loadFixture("tests/fixtures/ingest/hidden-input.json")).snapshot
    )
    const selection = packetFor(input)
    const { output } = await ollama(selection, "local", server(status, tags, response))
    const candidate = validateLesson(output, selection, input.source)
    expect(candidate).toEqual(
      validateLesson({ lesson: rules(selection) }, selection, input.source)
    )
    expect(candidate?.preserve).toContain("retry")
    expect(candidate?.citations).toHaveLength(2)
  })
  it("lets the model extract a supported adjacent explanation that rules skip", async () => {
    const sample = structuredClone(packet)
    sample.excerpts[0].text = "We kept the marker. Otherwise retries duplicate writes."
    expect(rules(sample)).toBeNull()
    const { output } = await ollama(sample, "local", server(status, tags, response))
    expect(validateLesson(output, sample, source.source)).toMatchObject({
      choice: "We kept the marker.",
      reason: "Otherwise retries duplicate writes.",
    })
  })
  it("rejects two real IDs that do not support the same decision", async () => {
    const sample = structuredClone(packet)
    sample.excerpts[0].text =
      "The queue now persists IDs. Otherwise a retry loses items. The client now locks writes. This prevents races."
    const reply = {
      done: true,
      message: { content: JSON.stringify({ choice: "a1", reason: "r2" }) },
    }
    await expect(ollama(sample, "local", server(status, tags, reply))).rejects.toThrow(
      "unsupported_claim"
    )
  })
  it("extracts a reported problem followed by an adopted fix", async () => {
    const sample = structuredClone(packet)
    sample.excerpts[0].text =
      "Previously, parallel calls overwrote state. The client now serializes writes."
    expect(rules(sample)).toBeNull()
    const { output } = await ollama(sample, "local", server(status, tags, response))
    expect(validateLesson(output, sample, source.source)).toMatchObject({
      choice: "The client now serializes writes.",
      reason: "Previously, parallel calls overwrote state.",
    })
  })
  it("excludes unrelated test reports and unsupported speculation before inference", async () => {
    const sample = structuredClone(packet)
    sample.excerpts[0].text =
      "We might keep the warning because the cap hides rows. Tests passed."
    const request = server(status, tags)
    expect((await ollama(sample, "local", request)).output.lesson).toBeNull()
    expect(request).toHaveBeenCalledTimes(2)
  })
  it.each([
    {
      inputs: [
        status,
        tags,
        {
          done: true,
          message: { content: JSON.stringify({ choice: "a999", reason: "r1" }) },
        },
      ],
      reason: "invalid_citation",
    },
    { inputs: [{}], reason: "ollama_cloud_enabled" },
    { inputs: [{ cloud: { disabled: false } }], reason: "ollama_cloud_enabled" },
    { inputs: [status, { models: [] }], reason: "model_not_local" },
    {
      inputs: [status, { models: [{ ...installed, remote_host: "other" }] }],
      reason: "model_not_local",
    },
    { inputs: [status, tags, { done: false }], reason: "invalid_model_response" },
    {
      inputs: [status, tags, { done: true, message: { content: "private text" } }],
      reason: "invalid_model_response",
    },
    {
      inputs: [
        status,
        tags,
        {
          done: true,
          message: { content: JSON.stringify({ lesson, other: "private text" }) },
        },
      ],
      reason: "invalid_model_response",
    },
    {
      inputs: [status, tags, new Response("private text", { status: 500 })],
      reason: "ollama_chat_failed",
    },
    {
      inputs: [status, tags, new DOMException("private text", "TimeoutError")],
      reason: "model_timeout",
    },
  ])("fails closed on $reason without fallback", async ({ inputs, reason }) => {
    const request = server(...inputs)
    await expect(ollama(packet, "local", request)).rejects.toMatchObject({
      reason,
      message: reason,
    })
    expect(request).toHaveBeenCalledTimes(inputs.length)
  })
  it("rejects remote selectors before reading any model data", async () => {
    const request = server()
    for (const name of [
      "a:cloud",
      "a-remote",
      "https://example.org",
      "../other",
      "a b",
    ]) {
      await expect(ollama(packet, name, request)).rejects.toThrow("invalid_model")
    }
    expect(request).not.toHaveBeenCalled()
  })
})
