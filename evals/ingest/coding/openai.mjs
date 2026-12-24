import { readFileSync } from "node:fs"
import { parseEnv } from "node:util"
import { budget, prompt, protocol, readAction } from "./agent.mjs"
import { reserveRequest } from "./spending.mjs"

export const defaultOpenAIModel = "gpt-5.4-mini-2026-03-17"
export const isOpenAIModel = (name) =>
  [defaultOpenAIModel, "gpt-5-mini-2025-08-07"].includes(name)

export function openAIKey() {
  if (process.env.OPENAI_API_KEY) return process.env.OPENAI_API_KEY
  try {
    const file = new URL("../../../.env.local", import.meta.url)
    return parseEnv(readFileSync(file, "utf8")).OPENAI_API_KEY
  } catch (error) {
    if (error.code === "ENOENT") return undefined
    throw Error("Cannot read the OpenAI key from .env.local")
  }
}

export function openAIAgent(
  name = defaultOpenAIModel,
  request = fetch,
  apiKey = openAIKey(),
  ledger
) {
  if (!isOpenAIModel(name)) throw Error("Choose a supported OpenAI model snapshot")
  if (!apiKey?.trim() || /\s/.test(apiKey))
    throw Error("Set OPENAI_API_KEY in your environment or .env.local")
  let problem = null
  const fail = (reason) => {
    problem = reason
    throw Error(reason)
  }
  return {
    identity: { provider: "openai", name, reasoning: "low" },
    get problem() {
      return problem
    },
    async next(input, canSearch, signal, remaining = budget.outputTokens) {
      if (problem) throw Error(problem)
      if (remaining < 16) return { error: "incomplete", inputTokens: 0, outputTokens: 0 }
      const body = {
        model: name,
        instructions: protocol(canSearch),
        input: prompt(input),
        store: false,
        stream: false,
        tools: [],
        reasoning: { effort: "low" },
        max_output_tokens: remaining,
      }
      let data
      try {
        reserveRequest(body, ledger)
      } catch (error) {
        return fail(error.code ? "Cannot reserve OpenAI test budget" : error.message)
      }
      try {
        const response = await request("https://api.openai.com/v1/responses", {
          method: "POST",
          redirect: "error",
          signal,
          headers: {
            Authorization: "Bearer " + apiKey,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
        })
        if (!response.ok)
          return fail(
            "OpenAI request failed (HTTP " +
              response.status +
              "). Check API access, billing and rate limits."
          )
        data = await response.json()
      } catch {
        return fail(
          problem ??
            (signal.aborted
              ? "OpenAI request timed out"
              : "OpenAI connection or response failed")
        )
      }
      if (data?.model !== name) return fail("Unexpected OpenAI model snapshot")
      const usage = {
        inputTokens: data.usage?.input_tokens,
        outputTokens: data.usage?.output_tokens,
      }
      if (!Object.values(usage).every((n) => Number.isSafeInteger(n) && n > 0))
        return fail("Missing OpenAI usage data")
      if (data.status === "incomplete") return { ...usage, error: "incomplete" }
      if (data.status !== "completed" || !Array.isArray(data.output))
        return fail("OpenAI did not complete the request")
      const items = data.output.filter((item) => item.type !== "reasoning")
      const [message] = items
      if (
        items.length !== 1 ||
        message.type !== "message" ||
        message.role !== "assistant" ||
        message.content?.length !== 1 ||
        message.content[0]?.type !== "output_text"
      )
        return { ...usage, error: "invalid_response" }
      const content = message.content[0].text
      if (typeof content !== "string" || content.includes(apiKey))
        return { ...usage, error: "invalid_response" }
      return readAction(content, canSearch, usage)
    },
  }
}
