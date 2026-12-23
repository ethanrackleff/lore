import { codingAgent } from "./agent.mjs"
import { experiment } from "./run.mjs"
import { pilot } from "./pilot.mjs"
const agent = await codingAgent(process.argv[2] ?? "gpt-oss")
const run = await experiment({
  tasks: pilot,
  pilot: true,
  agent,
  onRow: (row) => console.error(row.task, row.pass, row.error, row.elapsedMs),
})
console.log(JSON.stringify(run, null, 2))
if (run.rows.some((row) => row.error)) process.exitCode = 1
