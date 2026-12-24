import { readFileSync, writeFileSync } from "node:fs"
import { cases, run, audit } from "./click.mjs"
import { groups, runPaired, auditPaired } from "./paired.mjs"
import { decisions, readVault, vaultPlan } from "./vault.mjs"
import { connectorService } from "./notion-rows.mjs"

const [repo, ...args] = process.argv.slice(2)
const study =
  args[0] === "--study"
    ? JSON.parse(readFileSync(new URL("study.json", import.meta.url), "utf8"))
    : null
const tasks = study?.cases ?? cases
const approved = [...decisions, ...(study?.decisions ?? [])]
const [mode, file, arg, extra] = args.slice(study ? 1 : 0)
const read = (path) => JSON.parse(readFileSync(path, "utf8"))
const save = (path, data) =>
  writeFileSync(path, JSON.stringify(data, null, 2) + "\n", { flag: "wx", mode: 0o600 })
let snapshot
if (mode === "--requests") {
  const requests = []
  await readVault(
    connectorService(extra, (request) => {
      requests.push(request)
      return []
    }),
    arg,
    tasks,
    approved
  )
  save(file, { projectId: arg, dataSourceId: extra, requests })
} else {
  if (mode === "--live") {
    const { initServices } = await import("../../../src/services.js")
    const { resolveProjectScopeName } = await import("../../../src/core/project-scope.js")
    const services = await initServices()
    const project = await resolveProjectScopeName(
      services.projects,
      "ClickSandbox",
      "--project"
    )
    snapshot = await readVault(services.memories, project.id, tasks, approved)
  } else if (mode === "--connector") {
    const { projectId, dataSourceId, responses } = read(arg)
    snapshot = await readVault(
      connectorService(dataSourceId, (request) => {
        const match = responses.find(
          (r) => JSON.stringify(r.request) === JSON.stringify(request)
        )
        if (match?.has_more !== false || !Array.isArray(match.results))
          throw Error("Missing or truncated Notion result")
        return match.results
      }),
      projectId,
      tasks,
      approved
    )
  } else if (["--openai", "--audit", "--preview", "--resume"].includes(mode))
    snapshot = read(file)
  else
    throw Error(
      "Expected --live, --requests, --connector, --preview, --openai or --audit"
    )
  const { jobs, trace } = vaultPlan(repo, snapshot, tasks, approved)
  const requests = study ? groups(jobs).length : jobs.length
  console.log(
    JSON.stringify(
      { assignments: jobs.length, requests, reservationUSD: (requests * 3) / 100, trace },
      null,
      2
    )
  )
  if (mode === "--live" || mode === "--connector")
    save(file, { ...snapshot, trace, mode })
  if (mode === "--resume" && !study) throw Error("Resume requires --study")
  if (study && ["--openai", "--resume"].includes(mode))
    await runPaired(jobs, arg, mode === "--resume")
  else if (mode === "--openai") await run(jobs, arg)
  if (mode === "--audit") (study ? auditPaired : audit)(jobs, arg)
}
