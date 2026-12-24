import { z } from "zod/v4"

export const repoSchema = z
  .string()
  .regex(/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?\/[A-Za-z0-9_.-]{1,100}$/)
  .refine(
    (repo) =>
      ![".", ".."].includes(repo.split("/")[1]) && !repo.split("/")[0].includes("--")
  )
const timestamp = z.iso.datetime()
const path = z
  .string()
  .min(1)
  .max(4096)
  .refine(
    (value) =>
      !value.startsWith("/") &&
      !value
        .split("/")
        .some((segment) => !segment || segment === ".." || segment === ".") &&
      !/[\p{Cc}\p{Cf}]/u.test(value)
  )
const numberId = z.string().regex(/^[1-9]\d{0,30}$/)
export const sourceSchema = z.strictObject({
  repoId: numberId,
  repo: repoSchema,
  pr: z.number().int().positive(),
  url: z.url(),
  mergeSha: z.string().regex(/^[a-f0-9]{40}$/),
  mergedAt: timestamp,
  observedAt: timestamp,
  paths: z.array(path).max(500),
  contentHash: z.string().regex(/^[a-f0-9]{64}$/),
})
const evidenceSchema = z.strictObject({
  id: z.string().regex(/^(pr|review|inline|discussion):[1-9]\d{0,30}$/),
  kind: z.enum(["pr", "review", "inline", "discussion"]),
  url: z.url(),
  at: timestamp,
  path: path.optional(),
  parentId: z
    .string()
    .regex(/^inline:[1-9]\d{0,30}$/)
    .optional(),
  state: z
    .string()
    .regex(/^[A-Z_]{1,40}$/)
    .optional(),
  text: z.string().max(1000000),
})
export const snapshotSchema = z.strictObject({
  source: sourceSchema.omit({ contentHash: true }),
  title: z.string().min(1).max(1024),
  evidence: z.array(evidenceSchema).min(1).max(1501),
  warnings: z.array(z.string().regex(/^[a-z0-9_]+$/)).optional(),
})
export const noteSchema = z.strictObject({
  id: z.string().regex(/^[a-zA-Z0-9-]{1,80}$/),
  url: z.string().regex(/^https:\/\/(?:www\.)?notion\.so\/[a-zA-Z0-9-]+$/),
  title: z.string(),
  synopsis: z.string(),
  keywords: z.array(z.string()),
  projectIds: z.array(z.string()),
  content: z.string(),
  status: z.string(),
})
export type Note = z.infer<typeof noteSchema>
export type Snapshot = z.infer<typeof snapshotSchema>
export type Source = z.infer<typeof sourceSchema>
export type Evidence = z.infer<typeof evidenceSchema>
export const citationSchema = z.strictObject({
  evidenceId: z.string().min(1).max(64),
  excerpt: z.string().trim().min(1).max(240),
})
const claim = z.string().trim().min(1).max(350)
export const engineeringMemorySchema = z.strictObject({
  choice: claim,
  reason: claim,
  when: claim.optional(),
  preserve: claim.optional(),
  example: claim.optional(),
})
export type EngineeringMemory = z.infer<typeof engineeringMemorySchema>
export const lessonSchema = engineeringMemorySchema
  .pick({ choice: true, reason: true })
  .extend({
    title: z.string().trim().min(1).max(100),
    alternative: claim.optional(),
    citations: z.array(citationSchema).min(1).max(3),
  })
export const extractionSchema = z.strictObject({ lesson: lessonSchema.nullable() })
export type Lesson = z.infer<typeof lessonSchema>
export type Candidate = Omit<Lesson, "citations"> &
  EngineeringMemory & {
    key: string
    appliesTo: string[]
    citations: Array<{ evidenceId: string; excerpt: string; url: string }>
  }
export type Outcome =
  | "preview"
  | "created"
  | "duplicate"
  | "skipped"
  | "needs_review"
  | "incomplete"
  | "error"
  | "write_unknown"
export type Engine = {
  name: "rules" | "ollama"
  model: string | null
  revision: string
  digest?: string
}
export interface Report {
  version: 1
  mode: "dry_run" | "write"
  outcome: Outcome
  inventory: "unchecked" | "fixture" | "checked" | "failed"
  source: Source | null
  candidate: Candidate | null
  engine: Engine | null
  matches: { id: string; url: string; reason: string }[]
  reasons: string[]
  warnings: string[]
  memoryId: string | null
  memoryUrl: string | null
}
export class IngestError extends Error {
  constructor(
    readonly reason: string,
    readonly outcome: "error" | "incomplete" = "error",
    readonly warnings: string[] = []
  ) {
    super(reason)
  }
}
export function sourceKey({ repoId, pr }: Pick<Source, "repoId" | "pr">) {
  return `ghpr:v1:${repoId}:${pr}`
}
export function digestToken(hash: string) {
  return `sha256:${hash}`
}
export function emptyReport(write: boolean): Report {
  return {
    version: 1,
    mode: write ? "write" : "dry_run",
    outcome: "preview",
    inventory: "unchecked",
    source: null,
    candidate: null,
    engine: null,
    matches: [],
    reasons: [],
    warnings: [],
    memoryId: null,
    memoryUrl: null,
  }
}
