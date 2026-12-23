import { localModel } from "../local-model.mjs"

export const budget = { milliseconds: 90000, outputTokens: 768, seed: 42 }

export function protocol(canSearch) {
  return [
    "You are editing JavaScript. Give only a corrected return expression on one line. Do not include a return keyword, trailing semicolon, explanation or markdown.",
    "Use only parameters, primitive literals, comparisons, arithmetic, logical and ternary operators. No property access or calls. Preserve other behavior.",
    "Use a project note only if relevant.",
    ...(canSearch
      ? [
          "You may instead search Lore once for project decisions before answering. To search, respond with SEARCH followed by a short keyword query on one line.",
        ]
      : []),
  ].join(" ")
}

export function prompt(input) {
  const note = input.note ?? input.search?.result
  const text = [input.request, input.file]
  if (note) text.push("Project note — " + note.title, note.text)
  else if (input.search) text.push("No project note found.")
  return text.join("\n")
}

export async function codingAgent(name, request, gpuLayers) {
  if (gpuLayers !== undefined && (!Number.isSafeInteger(gpuLayers) || gpuLayers < 0))
    throw Error("Invalid GPU layer count")
  const client = await localModel(name, request)
  return {
    identity: client.identity,
    async next(input, canSearch, signal, remaining = budget.outputTokens) {
      const data = await client.chat(
        {
          options: {
            temperature: 0,
            seed: budget.seed,
            num_predict: remaining,
            ...(gpuLayers === undefined ? {} : { num_gpu: gpuLayers, use_mmap: true }),
          },
          think: client.identity.name.startsWith("gpt-oss:") ? "low" : false,
          messages: [
            { role: "system", content: protocol(canSearch) },
            { role: "user", content: prompt(input) },
          ],
        },
        signal
      )
      if (
        !Number.isSafeInteger(data.prompt_eval_count) ||
        data.prompt_eval_count < 1 ||
        !Number.isSafeInteger(data.eval_count) ||
        data.eval_count < 1
      )
        throw Error("Missing token counts")
      const usage = { inputTokens: data.prompt_eval_count, outputTokens: data.eval_count }
      if (!data.done || data.done_reason === "length" || data.message?.tool_calls?.length)
        return { ...usage, error: "incomplete" }
      return readAction(data.message?.content, canSearch, usage)
    },
  }
}

export function readAction(content, canSearch, usage) {
  if (typeof content !== "string") return { ...usage, error: "invalid_response" }
  const text = content.trim()
  const query = text.match(/^SEARCH +([^\n]{1,240})$/)?.[1]
  if (canSearch && query) return { ...usage, query }
  if (!text || /^SEARCH\b/.test(text) || text.includes("\n"))
    return { ...usage, error: "invalid_action" }
  return { ...usage, expression: text }
}
