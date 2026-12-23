import { createHash } from "node:crypto"
import { existsSync, lstatSync, realpathSync } from "node:fs"
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises"
import { homedir } from "node:os"
import { dirname, join } from "node:path"
import { z } from "zod/v4"
import { withLocalLock } from "../../../core/autosave-learning-lock.js"
import { MemoryCreatePartialFailureError } from "../../../core/memory.js"
import { classify } from "../../../core/ingest/planner.js"
import {
  digestToken,
  IngestError,
  noteSchema,
  sourceKey,
  type Note,
  type Report,
  type Source,
} from "../../../core/ingest/types.js"
import { notionPageUrl } from "../../output.js"
import { renderBody } from "./render.js"
import type { IngestVault } from "./vault.js"

const pendingSchema = z.strictObject({
  key: z.string(),
  revision: z.string().regex(/^[a-f0-9]{64}$/),
  bodyHash: z.string().regex(/^[a-f0-9]{64}$/),
  pageId: noteSchema.shape.id.optional(),
})
type Pending = z.infer<typeof pendingSchema>

function hash(text: string) {
  return createHash("sha256").update(text).digest("hex")
}

function bodyHash(body: string) {
  return hash(body.replace(/\s+/gu, " ").trim())
}

function storage(vault: IngestVault, source: Source) {
  const scope = [vault.vaultId, vault.projectId]
    .map((id) => id.toLowerCase().replaceAll("-", ""))
    .join(":")
  const home = realpathSync(homedir())
  const directory = join(home, ".local", "state", "lore", "ingest", hash(scope))
  for (let p = directory; p !== dirname(p); p = dirname(p)) {
    if (
      p === process.cwd() ||
      existsSync(join(p, ".git")) ||
      (p.startsWith(home + "/") &&
        lstatSync(p, { throwIfNoEntry: false })?.isSymbolicLink())
    ) {
      throw new IngestError("unsafe_state_directory")
    }
  }
  return {
    directory,
    marker: join(directory, `${source.repoId}-${source.pr}.pending.json`),
  }
}

function unknown(report: Report, reason: string, id?: string): Report {
  return {
    ...report,
    outcome: "write_unknown",
    reasons: [reason],
    memoryId: id ?? null,
    memoryUrl: id ? notionPageUrl(id) : null,
  }
}

async function verified(
  vault: IngestVault,
  id: string,
  pending: Pending,
  recovery: boolean
) {
  const row = await vault.read(id)
  const content = recovery
    ? row.content.split(/\n---\s*\n## Reviewed \(\d{4}-\d{2}-\d{2}\)/u)[0]
    : row.content
  return (
    row.id === id &&
    row.kind === "note" &&
    row.source === "manual" &&
    (row.status === "proposed" ||
      (recovery && ["accepted", "rejected"].includes(row.status))) &&
    row.projectIds.length === 1 &&
    row.projectIds[0] === vault.projectId &&
    row.keywords.includes(pending.key) &&
    row.keywords.includes(digestToken(pending.revision)) &&
    row.keywords.filter((k) => /^(ghpr:|sha256:)/u.test(k)).length === 2 &&
    bodyHash(content) === pending.bodyHash
  )
}

async function recover(
  vault: IngestVault,
  report: Report,
  marker: string,
  notes: Note[]
): Promise<Report> {
  let id: string | undefined
  try {
    const pending = pendingSchema.parse(JSON.parse(await readFile(marker, "utf8")))
    if (pending.key !== sourceKey(report.source!)) return unknown(report, "pending_write")
    id = pending.pageId
    const exact = notes.filter((n) => n.keywords.includes(pending.key))
    if (exact.length !== 1 || (id && id !== exact[0].id))
      return unknown(report, "pending_write", id)
    id = exact[0].id
    if (await verified(vault, id, pending, true)) {
      const result = classify(report, notes, vault.projectId)
      if (result.outcome === "duplicate" || result.outcome === "needs_review") {
        await unlink(marker)
        return result
      }
    }
  } catch {
    return unknown(report, "pending_write", id)
  }
  return unknown(report, "pending_write", id)
}

export async function reconcilePending(
  vault: IngestVault,
  report: Report
): Promise<Report> {
  if (report.mode !== "write" || !report.source) return report
  const { directory, marker } = storage(vault, report.source)
  if (!existsSync(marker)) return report
  return withLocalLock(directory, "ingest", async () => {
    if (!existsSync(marker)) return report
    return recover(vault, report, marker, await vault.inventory())
  })
}

export async function writeProposal(
  vault: IngestVault,
  report: Report,
  recheck: (notes: Note[]) => Report
): Promise<Report> {
  const { candidate, source } = report
  if (report.mode !== "write" || report.outcome !== "preview") return report
  if (
    !candidate ||
    !source ||
    report.inventory !== "checked" ||
    candidate.key !== sourceKey(source)
  ) {
    throw new IngestError("invalid_proposal")
  }
  const { directory, marker } = storage(vault, source)
  await mkdir(directory, { recursive: true, mode: 0o700 })
  return withLocalLock(directory, "ingest", async (): Promise<Report> => {
    const notes = await vault.inventory()
    if (existsSync(marker)) return recover(vault, report, marker, notes)
    const current = recheck(notes)
    if (current.outcome !== "preview") return current
    await vault.verifyProject()
    const content = renderBody(report)
    const pending: Pending = {
      key: candidate.key,
      revision: source.contentHash,
      bodyHash: bodyHash(content),
    }
    await writeFile(marker, JSON.stringify(pending), {
      flag: "wx",
      mode: 0o600,
      flush: true,
    })
    let id: string | undefined
    try {
      id = noteSchema.shape.id.parse(
        await vault.create({
          title: candidate.title,
          content,
          synopsis: candidate.choice
            .slice(0, vault.synopsisMax)
            .replace(/[\uD800-\uDBFF]$/, ""),
          keywords: [candidate.key, digestToken(source.contentHash)].join(" "),
          projectIds: [vault.projectId],
          source: "manual",
          kind: "note",
          status: "proposed",
          tags: [],
          preserveOnBodyFailure: true,
        })
      )
      if ((await verified(vault, id, pending, false)) && (await vault.visible(id))) {
        await unlink(marker)
        return {
          ...report,
          outcome: "created",
          memoryId: id,
          memoryUrl: notionPageUrl(id),
        }
      }
    } catch (error) {
      if (error instanceof MemoryCreatePartialFailureError) {
        id = noteSchema.shape.id.safeParse(error.pageId).data
      }
    }
    if (id) {
      await writeFile(marker, JSON.stringify({ ...pending, pageId: id }), {
        mode: 0o600,
        flush: true,
      }).catch(() => {})
    }
    return unknown(report, "unverified_write", id)
  })
}
