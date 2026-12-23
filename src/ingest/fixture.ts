import { readFile } from "node:fs/promises"
import { z } from "zod/v4"
import { IngestError, noteSchema, snapshotSchema } from "../core/ingest/types.js"

const fixtureSchema = snapshotSchema.omit({ warnings: true, source: true }).extend({
  version: z.literal(1),
  now: z.iso.datetime(),
  source: snapshotSchema.shape.source.omit({ observedAt: true }).extend({
    observedAt: z.iso.datetime().optional(),
    contentHash: z.string().optional(),
  }),
  inventory: z.strictObject({
    projectId: z.string().min(1),
    notes: z.array(noteSchema).max(200),
  }),
})
export async function loadFixture(filename: string) {
  try {
    const data = fixtureSchema.parse(JSON.parse(await readFile(filename, "utf8")))
    const { source, now, title, evidence, inventory } = data
    delete source.contentHash
    const snapshot = { source: { ...source, observedAt: now }, title, evidence }
    return { snapshot, inventory }
  } catch {
    throw new IngestError("invalid_fixture")
  }
}
