import { readFileSync } from "node:fs"
import { parseArgs } from "node:util"
import { audit } from "./audit.mjs"
import { retry } from "./retry.mjs"
import { budget, codingAgent } from "./agent.mjs"
import { defaultOpenAIModel, isOpenAIModel, openAIAgent } from "./openai.mjs"
import { pilot } from "./pilot.mjs"
import { tasks as standard, withExample } from "./tasks.mjs"
import { experiment, validate } from "./run.mjs"
import { fixtureSearch } from "./search.mjs"

const { values } = parseArgs({
  options: {
    retry: { type: "string" },
    "gpu-layers": { type: "string" },
    model: { type: "string" },
    seed: { type: "string" },
    example: { type: "boolean" },
    openai: { type: "boolean" },
    pilot: { type: "boolean" },
    "dry-run": { type: "boolean" },
  },
})
async function main() {
  if (values.pilot && values.example) throw Error("Use --example on the historical suite")
  if (values.openai && values["gpu-layers"] !== undefined)
    throw Error("GPU settings apply to Ollama only")
  const previous =
    values.retry === undefined ? null : JSON.parse(readFileSync(values.retry, "utf8"))
  if (previous) {
    if (
      values.model !== undefined ||
      values.seed !== undefined ||
      values.pilot ||
      values.example
    )
      throw Error("Retry preserves the original settings")
    audit(previous)
    if ((previous.model.provider === "openai") !== Boolean(values.openai))
      throw Error(
        "Retry requires the same provider. Use --openai only for OpenAI reports."
      )
  }
  const name =
    previous?.model.name ??
    values.model ??
    (values.openai ? defaultOpenAIModel : "gpt-oss")
  if (values.openai && !isOpenAIModel(name))
    throw Error("Choose a supported OpenAI model snapshot")
  const tasks = values.pilot
    ? pilot
    : values.example || previous?.example
      ? withExample()
      : standard
  validate(tasks)
  if (values["dry-run"]) {
    const trials = previous
      ? previous.rows.filter((row) => row.error).length
      : tasks.length * (values.pilot ? 1 : 4)
    const optional = previous
      ? previous.rows.filter((row) => row.error && row.condition === "optional").length
      : values.pilot
        ? 0
        : tasks.length
    console.log(
      JSON.stringify(
        {
          provider: values.openai ? "openai" : "ollama",
          model: name,
          example: Boolean(values.example || previous?.example),
          trials,
          maxRequests: trials + optional,
          maxOutputTokens: trials * budget.outputTokens,
        },
        null,
        2
      )
    )
    return
  }
  const gpuLayers =
    values["gpu-layers"] === undefined ? undefined : Number(values["gpu-layers"])
  const agent = values.openai
    ? openAIAgent(name)
    : await codingAgent(name, undefined, gpuLayers)
  const onRow = (row) =>
    console.error(
      row.task,
      row.condition,
      row.error ?? row.failure ?? "pass",
      row.elapsedMs + "ms"
    )
  const report = previous
    ? await retry(previous, agent, onRow)
    : await experiment({
        tasks,
        agent,
        seed: values.seed,
        pilot: values.pilot,
        search: fixtureSearch(tasks),
        onRow,
      })
  if (values.example) report.example = true
  if (!values.pilot) audit(report)
  console.log(JSON.stringify(report, null, 2))
  if (agent.problem) console.error(agent.problem)
  if (report.rows.some((row) => row.error)) process.exitCode = 1
}
await main()
