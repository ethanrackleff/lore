import { initServices, type LoreServices } from "../../../services.js"
import { resolveProjectByName } from "../../../core/project-scope.js"
import { IngestError, noteSchema, type Note } from "../../../core/ingest/types.js"
import { resolveMemorySynopsisMaxChars } from "../../../policy/memory-synopsis.js"
import type { CreateMemoryInput, Memory } from "../../../types.js"
import { notionPageUrl } from "../../output.js"

const maxRows = 200

async function activeProject(services: LoreServices, name: string) {
  try {
    const project = await resolveProjectByName(services.projects, name, "--project")
    if (!project.id || project.name !== name || project.status !== "active") {
      throw new IngestError("project_unresolved")
    }
    return project.id
  } catch (error) {
    const message = error instanceof Error ? error.message : ""
    if (/^Multiple (?:active )?projects named /.test(message)) {
      throw new IngestError("project_ambiguous")
    }
    if (message.includes("because it is archived")) {
      throw new IngestError("project_archived")
    }
    throw new IngestError("project_unresolved")
  }
}

function sourceToken(token: string) {
  return token.replace(/^ghpr\\?:v1\\?:(\d+)\\?:(\d+)$/, "ghpr:v1:$1:$2")
}

function proposalMarkdown(markdown: string) {
  return markdown
    .replace(
      /^<b>(Choice|When|Preserve|Example|Reason|Alternative|Scope|Evidence)<\/b>(?= — |$)/gm,
      "**$1**"
    )
    .replace(
      /^Source key: (\S+)$/gm,
      (_, token: string) => "Source key: " + sourceToken(token)
    )
    .replace(/^\*\*Scope\*\* — .+$/gm, (line) =>
      line.replace(/\[([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\]\(https?:\/\/\1\/?\)/g, "$1")
    )
}

export function parseStoredNote(
  memory: Pick<
    Memory,
    "id" | "title" | "synopsis" | "projectIds" | "status" | "keywords"
  >,
  markdown: string
): Note {
  const { id, title, synopsis, projectIds, status, keywords } = memory
  return noteSchema.parse({
    id,
    title,
    synopsis,
    projectIds,
    status,
    url: notionPageUrl(id),
    keywords: keywords.split(/\s+/).filter(Boolean).map(sourceToken),
    content: proposalMarkdown(markdown),
  })
}

async function loadNote(services: LoreServices, memory: Memory): Promise<Note> {
  const body = await services.client.pages.retrieveMarkdown({ page_id: memory.id })
  if (
    body.truncated !== false ||
    !Array.isArray(body.unknown_block_ids) ||
    body.unknown_block_ids.length ||
    (body.id && body.id !== memory.id)
  ) {
    throw new IngestError("inventory_incomplete", "incomplete")
  }
  return parseStoredNote(memory, body.markdown)
}

async function inventory(services: LoreServices, projectId: string): Promise<Note[]> {
  const records = new Map<string, Memory>()
  try {
    for (const status of [undefined, "proposed", "rejected"] as const) {
      const cursors = new Set<string>()
      let startCursor: string | undefined
      do {
        const page = await services.memories.list({
          projectId,
          ...(status ? { status } : {}),
          ...(startCursor ? { startCursor } : {}),
          recallPolicy: "all",
          includeUnscoped: true,
          includeContent: false,
          limit: Math.min(100, maxRows + 1 - records.size),
        })
        if (
          page.capped ||
          (page.nextCursor && cursors.has(page.nextCursor)) ||
          cursors.size > maxRows
        ) {
          throw new IngestError("inventory_incomplete", "incomplete")
        }
        for (const row of page.items) {
          if (row.projectIds.length && !row.projectIds.includes(projectId)) continue
          if (records.size === maxRows && !records.has(row.id))
            throw new IngestError("inventory_limit", "incomplete")
          records.set(row.id, row)
        }
        startCursor = page.nextCursor
        if (startCursor) cursors.add(startCursor)
      } while (startCursor)
    }
    const notes: Note[] = []
    for (const memory of records.values()) notes.push(await loadNote(services, memory))
    return notes
  } catch (error) {
    if (error instanceof IngestError) throw error
    throw new IngestError("inventory_incomplete", "incomplete")
  }
}

export async function openVault(project: string) {
  if (!project.trim()) throw new IngestError("project_unresolved")
  const services = await initServices(undefined, { driftCheck: false }).catch(() => {
    throw new IngestError("vault_unavailable")
  })
  const projectId = await activeProject(services, project)
  const vaultId = services.config.vault.pageId
  if (!vaultId) throw new IngestError("vault_unavailable")
  return {
    projectId,
    vaultId,
    synopsisMax: resolveMemorySynopsisMaxChars(services.config),
    inventory: () => inventory(services, projectId),
    async verifyProject() {
      services.projects.clearNameCache()
      if ((await activeProject(services, project)) !== projectId) {
        throw new IngestError("project_changed")
      }
    },
    async create(input: CreateMemoryInput) {
      return (await services.memories.create(input)).id
    },
    async visible(id: string) {
      const page = await services.memories.list({
        projectId,
        status: "proposed",
        recallPolicy: "all",
        includeUnscoped: false,
        sortBy: "created_time",
        direction: "descending",
        limit: 100,
      })
      return page.items.some((row) => row.id === id)
    },
    async read(id: string) {
      const memory = await services.memories.getPropertiesById(id)
      const note = await loadNote(services, memory)
      return { ...note, kind: memory.kind, source: memory.source }
    },
  }
}

export type IngestVault = Awaited<ReturnType<typeof openVault>>
