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
    content: JSON.stringify({
      lesson: {
        choice: "[pr:42] " + lesson!.choice,
        reason: "[pr:42] " + lesson!.reason,
        confirmation: null,
      },
    }),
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
      citations: [{ url: source.source.url }, { url: source.source.url }],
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
      id: "pr:42",
      kind: "pr",
      text: packet.excerpts[0].text,
    })
  })
  it.each([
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
