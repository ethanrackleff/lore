import { setTimeout as delay } from "node:timers/promises"
import { z } from "zod/v4"
import {
  IngestError,
  repoSchema,
  type Evidence,
  type Snapshot,
} from "../core/ingest/types.js"

const origin = "https://api.github.com"
const byteLimit = 5 * 1024 * 1024
const id = z.string().regex(/^[1-9]\d*$/)
const at = z.iso.datetime()
const count = z.int().nonnegative()
const repository = z.object({
  id,
  full_name: repoSchema,
  private: z.boolean(),
  visibility: z.string(),
})
const sha = z.string().regex(/^[0-9a-f]{40}$/)
const issueEvent = z.object({
  event: z.string(),
  created_at: at,
  commit_id: sha.nullish(),
  commit_url: z.string().nullish(),
})
const pull = z.object({
  id,
  number: count,
  html_url: z.string(),
  base: z.object({ repo: z.object({ id }) }),
  title: z.string().min(1),
  body: z.string().nullable(),
  created_at: at,
  updated_at: at,
  merged_at: at.nullable(),
  merge_commit_sha: sha.nullish(),
  changed_files: count,
  comments: count,
  review_comments: count,
})
const event = z.object({
  id,
  html_url: z.string(),
  user: z.object({ type: z.string(), login: z.string() }),
  body: z.string(),
})
const review = event.extend({
  state: z.enum(["PENDING", "APPROVED", "CHANGES_REQUESTED", "COMMENTED", "DISMISSED"]),
  submitted_at: at.nullish(),
  body: z.string().nullable(),
})
const comment = event.extend({ created_at: at })
const inline = comment.extend({ path: z.string().min(1), in_reply_to_id: id.optional() })
const file = z.object({
  filename: z.string().min(1),
  status: z.enum([
    "added",
    "removed",
    "modified",
    "renamed",
    "copied",
    "changed",
    "unchanged",
  ]),
})

interface GithubOptions {
  fetch?: typeof fetch
  sleep?: (ms: number) => Promise<void>
  now?: () => number
}

function incomplete(reason: string): never {
  throw new IngestError(reason, "incomplete")
}

function checked<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input)
  if (!parsed.success) incomplete("github_invalid_response")
  return parsed.data
}

async function readJson(response: Response): Promise<unknown> {
  if (!response.body) incomplete("github_missing_body")
  if (Number(response.headers.get("content-length")) > byteLimit) {
    await response.body.cancel().catch(() => {})
    incomplete("github_response_too_large")
  }
  let bytes = 0
  const chunks: Uint8Array[] = []
  for await (const chunk of response.body) {
    bytes += chunk.byteLength
    if (bytes > byteLimit) incomplete("github_response_too_large")
    chunks.push(chunk)
  }
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks))
    // The Node 22 reviver exposes the original digits even past MAX_SAFE_INTEGER.
    return JSON.parse(text, (key, value, context?: { source?: string }) => {
      if ((key === "id" || key === "in_reply_to_id") && typeof value === "number") {
        return context?.source ?? (Number.isSafeInteger(value) ? String(value) : null)
      }
      return value
    })
  } catch {
    incomplete("github_invalid_json")
  }
}

function retryAt(headers: Headers, now: number): string {
  const seconds = headers.get("retry-after")
  const reset = headers.get("x-ratelimit-reset")
  const retry =
    seconds && /^\d{1,8}$/.test(seconds)
      ? now + Number(seconds) * 1000
      : reset && /^\d{1,11}$/.test(reset)
        ? Number(reset) * 1000
        : now + 60_000
  return "retry_at=" + new Date(retry).toISOString()
}

function githubReader(options: GithubOptions, now: () => number) {
  const token = process.env.GITHUB_TOKEN?.trim()
  const headers = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2026-03-10",
    "User-Agent": "lore-ingest",
    ...(token ? { Authorization: "Bearer " + token } : {}),
  }
  return async (url: string, requiredPage = false) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt)
        await (options.sleep ?? delay)(200 * 2 ** attempt + Math.random() * 200)
      try {
        const response = await (options.fetch ?? fetch)(url, {
          method: "GET",
          redirect: "manual",
          signal: AbortSignal.timeout(15_000),
          headers,
        })
        const { status, headers: h } = response
        if (status === 200) return { data: await readJson(response), link: h.get("link") }
        await response.body?.cancel().catch(() => {})
        if (
          status === 429 ||
          (status === 403 &&
            (h.has("retry-after") || h.get("x-ratelimit-remaining") === "0"))
        ) {
          throw new IngestError("github_rate_limited", "error", [retryAt(h, now())])
        }
        if (status === 401 || status === 403) throw new IngestError("github_unauthorized")
        if (status >= 300 && status < 400) throw new IngestError("github_redirect")
        if (status === 404 && requiredPage) incomplete("github_missing_page")
        if (status < 500) throw new IngestError("github_request_failed")
        if (attempt === 2) incomplete("github_unavailable")
      } catch (error) {
        if (error instanceof IngestError) throw error
        if (attempt === 2) incomplete("github_read_failed")
      }
    }
    return incomplete("github_read_failed")
  }
}

function nextPage(link: string | null, path: string, idPath: string, page: number) {
  if (!link) return
  const links = link
    .split(/,\s*(?=<)/)
    .map((part) => /^<([^>]+)>;\s*rel="([^"]+)"$/.exec(part.trim()))
  if (links.some((part) => !part)) incomplete("github_invalid_pagination")
  const next = links.filter((part) => part?.[2] === "next")
  if (!next.length) return
  if (page === 5) incomplete("github_page_limit")
  if (next.length !== 1) incomplete("github_invalid_pagination")
  const url = URL.parse(next[0]![1]!)
  if (
    !url ||
    url.origin !== origin ||
    url.username ||
    url.password ||
    url.hash ||
    (url.pathname !== path && url.pathname !== idPath) ||
    url.searchParams.size !== 2 ||
    url.searchParams.get("per_page") !== "100" ||
    url.searchParams.get("page") !== String(page + 1)
  )
    incomplete("github_invalid_pagination")
  return url.href
}

export async function readGithub(
  repo: string,
  pr: number,
  options: GithubOptions = {}
): Promise<Snapshot> {
  if (!repoSchema.safeParse(repo).success || !Number.isSafeInteger(pr) || pr < 1) {
    throw new IngestError("invalid_source")
  }
  const now = options.now ?? Date.now
  const get = githubReader(options, now)
  const root = "/repos/" + repo
  const info = checked(repository, (await get(origin + root)).data)
  if (info.private || info.visibility !== "public") throw new IngestError("private_repo")
  if (info.full_name.toLowerCase() !== repo.toLowerCase())
    incomplete("github_repo_mismatch")
  const url = `https://github.com/${info.full_name}/pull/${pr}`
  const endpoint = "/pulls/" + pr
  const current = async (recheck = false) =>
    checked(pull, (await get(origin + root + endpoint, recheck)).data)
  const start = await current()
  if (start.base.repo.id !== info.id || start.number !== pr || start.html_url !== url)
    incomplete("github_pr_mismatch")
  if (!start.merged_at) throw new IngestError("unmerged_pr")

  async function pages<T>(suffix: string, schema: z.ZodType<T>) {
    const path = root + suffix
    const items: T[] = []
    let pageUrl: string | undefined = origin + path + "?per_page=100"
    for (let page = 1; pageUrl; page++) {
      const { data, link } = await get(pageUrl, true)
      items.push(...checked(z.array(schema).max(100), data))
      pageUrl = nextPage(link, path, "/repositories/" + info.id + suffix, page)
    }
    return items
  }

  // GitHub can omit merge_commit_sha on a merged PR. Its merged issue event records the base commit.
  async function mergeCommit(prData: z.infer<typeof pull>) {
    if (prData.merge_commit_sha) return prData.merge_commit_sha
    if (prData.merge_commit_sha === null) incomplete("github_missing_sha")
    const merged = (await pages("/issues/" + pr + "/events", issueEvent)).filter(
      (e) => e.event === "merged"
    )
    const event = merged[0]
    if (
      merged.length !== 1 ||
      !event.commit_id ||
      event.created_at !== prData.merged_at ||
      event.commit_url !==
        origin + "/repos/" + info.full_name + "/commits/" + event.commit_id
    )
      incomplete("github_missing_sha")
    return event.commit_id
  }
  const mergeSha = await mergeCommit(start)
  const evidence: Evidence[] = [
    {
      id: "pr:" + start.id,
      kind: "pr",
      url,
      at: start.created_at,
      text: start.body ?? "",
    },
  ]
  const seen = new Set<string>()
  function keep(
    row: z.infer<typeof review> | z.infer<typeof comment>,
    kind: "review" | "inline" | "discussion"
  ) {
    const anchor = {
      review: "pullrequestreview-",
      inline: "discussion_r",
      discussion: "issuecomment-",
    }[kind]
    const fragment = "#" + anchor + row.id
    if (
      row.html_url !== url + fragment &&
      !(kind === "inline" && row.html_url === url + "/files" + fragment)
    )
      incomplete("github_invalid_permalink")
    if (seen.has(row.html_url)) incomplete("github_duplicate_event")
    seen.add(row.html_url)
    return row.user.type !== "Bot" && !/\[bot\]$/i.test(row.user.login)
  }

  for (const row of await pages(endpoint + "/reviews", review)) {
    if (row.state === "PENDING" || !keep(row, "review")) continue
    if (!row.submitted_at) incomplete("github_missing_submission")
    evidence.push({
      kind: "review",
      id: "review:" + row.id,
      url: row.html_url,
      at: row.submitted_at,
      text: row.body ?? "",
      state: row.state,
    })
  }
  const replies = await pages(endpoint + "/comments", inline)
  if (replies.length !== start.review_comments) incomplete("github_comment_count")
  for (const row of replies) {
    if (!keep(row, "inline")) continue
    evidence.push({
      kind: "inline",
      id: "inline:" + row.id,
      url: row.html_url,
      at: row.created_at,
      text: row.body,
      path: row.path,
      ...(row.in_reply_to_id ? { parentId: "inline:" + row.in_reply_to_id } : {}),
    })
  }
  const discussion = await pages("/issues/" + pr + "/comments", comment)
  if (discussion.length !== start.comments) incomplete("github_comment_count")
  for (const row of discussion) {
    if (!keep(row, "discussion")) continue
    evidence.push({
      kind: "discussion",
      id: "discussion:" + row.id,
      url: row.html_url,
      at: row.created_at,
      text: row.body,
    })
  }
  const files = await pages(endpoint + "/files", file)
  const paths = [...new Set(files.map((row) => row.filename))].sort()
  if (paths.length !== start.changed_files || paths.length !== files.length)
    incomplete("github_file_count")
  const end = await current(true)
  if (
    JSON.stringify(end) !== JSON.stringify(start) ||
    (await mergeCommit(end)) !== mergeSha
  )
    incomplete("github_snapshot_changed")
  return {
    source: {
      repoId: info.id,
      repo: info.full_name,
      pr,
      url,
      mergeSha,
      mergedAt: start.merged_at,
      observedAt: new Date(now()).toISOString(),
      paths,
    },
    title: start.title,
    evidence,
  }
}
