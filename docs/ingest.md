# Engineering memory from one pull request

Use this fork's built CLI with Node 22. The published upstream package does not include this command. A lesson records a choice, the constraint behind it and the exact evidence a maintainer can check.

## Try it offline

From the checkout root, run the following commands.

```sh
npm ci
npm run build
node dist/cli.js ingest github --help
node dist/cli.js ingest github --fixture tests/fixtures/ingest/cap.json
node dist/cli.js ingest github --fixture tests/fixtures/ingest/hidden-input.json
node dist/cli.js ingest github --fixture tests/fixtures/ingest/routine.json --json
```

The fictional search example proposes keeping a warning when filtering hides all results. The routine edit returns `skipped` with `no_decision`. Fixtures use a frozen clock, a synthetic inventory and rules. They never start a vault, contact GitHub, query a model or write notes.

## What to put in an engineering memory

The [hidden prompt fixture](../tests/fixtures/ingest/hidden-input.json) demonstrates a decision a future maintainer can test.

| Field | Question | Example |
| --- | --- | --- |
| Choice | What did we decide? | Mask rejected input. |
| When | Under which condition? | A hidden prompt fails validation. |
| Preserve | What must keep working? | Users can retry without exposing input. |
| Example | How would we notice a regression? | Rejecting sample123 prints an error without sample123, then asks again. |
| Reason | Why does it matter? | Validators may repeat the value in their errors. |

For a PR description, write `Decision:` and `Reason:` on consecutive lines. Add any supported `When:`, `Preserve:` and `Example:` lines directly below them in the same paragraph. The importer can also read a leading “When …,” or “If …,” condition and an adjacent “For example, …” sentence. Both extractors attach only text supported by the selected passage. Missing fields stay absent. Scope lists files and does not establish when a rule is valid.

The page keeps the full decision and links to the evidence. The searchable synopsis starts with the choice and adds complete clauses that fit the configured limit (150 characters by default). Open the page to check omitted details. A reviewer should compare the example to a caller or test at the cited revision. A PR description can overstate what the code actually did.

## Preview a public PR

```sh
node dist/cli.js ingest github --repo makenotion/lore --pr 936 --dry-run --json
```

Preview is the default. With no project, the report says `inventory: unchecked`. No Notion credentials are needed. GitHub reads are anonymous unless you set `GITHUB_TOKEN` in the environment. Use only a narrowly scoped public-read token. A run can need nine requests or more with pagination. If GitHub throttles a read, wait until the reported retry time.

A conservative screen skips version releases, common formatting work and documentation-only reports or designs. The rules extractor looks for an implemented choice with a reason in one passage, such as “We kept the warning because filtering can hide matches.” Paired Decision and Rationale fields also work. A suggestion alone is insufficient. The importer may abstain on valid decisions expressed less directly. It withholds potentially sensitive text before extraction. For example, the live #936 description triggered the local-path screen during development. Use the synthetic cap case for a reproducible demonstration.

## Use an installed local model

Start an Ollama server with [cloud features disabled](https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features). If another server already owns port 11434, restart that server with the setting. Choose a locally installed tag listed by `ollama list`.

```sh
OLLAMA_NO_CLOUD=1 OLLAMA_HOST=127.0.0.1:11434 ollama serve
```

In another terminal, set `LOCAL_MODEL` to the installed tag and run a preview.

```sh
node dist/cli.js ingest github --repo "$REPO" --pr "$PR" \
  --extract ollama --model "$LOCAL_MODEL" --dry-run --json
```

The hybrid extractor runs the same routine and privacy checks as rules. It identifies candidate passages, including adjacent descriptions of a failure and its fix. The model selects the exact choice and rationale by ID or abstains. The validator reconstructs the pair from source text. A correction, unsupported pairing or unrelated review confirmation blocks a proposal. Human review remains mandatory for acceptance.

The adapter requires `/api/status` to confirm that cloud features are disabled. It checks `/api/tags` before sending the bounded evidence packet to local `/api/chat`. It asks the server to reject oversized inputs instead of truncating them and never pulls a model. It selects exact passages, so a paraphrase cannot become a citation. A missing server, unsupported API, invented citation, unsupported claim or timeout stops the run. No fallback extractor runs. Check the cited text yourself. A quote can match exactly and still support a different interpretation.

## Review in an isolated project

Configure an existing sandbox vault as in [authentication](authentication.md) and create a small, active project with a unique exact name. Keep one operator responsible for writes across machines. The local lock cannot coordinate different hosts. Select one public merged PR with a supported choice and reason. Set `REPO` to `owner/repository` and `PR` to the decimal number.

```sh
node dist/cli.js ingest github --repo "$REPO" --pr "$PR" --project LoreSandbox --json
node dist/cli.js ingest github --repo "$REPO" --pr "$PR" --project LoreSandbox --write-candidates --json
node dist/cli.js inbox list --project LoreSandbox
node dist/cli.js search "" --project LoreSandbox --limit 100 --json
```

1. Proceed to the explicit write only if the preview has the right scope, citations and `inventory: checked`. For Ollama, include the same extractor and model flags on both runs. The write fetches everything again. It creates at most one `manual` note directly in `proposed` status. Use the returned `memoryId` and `memoryUrl` to inspect the **actual** proposal. Pending entries belong in the inbox and must be absent from normal knowledge search.
2. The empty query lists visible memories directly without requiring Notion AI. Confirm that `capped` is false and the pending ID is absent. Verify the cited PR, review disposition, timestamps, affected paths and rationale. If you approve, run `node dist/cli.js inbox approve "$ID" --reason "Verified the cited behavior"`. Repeat the same listing and check for that ID with status `accepted`. Test [ranked search](cli/contracts/search.md) separately.
3. For a separate rejection check, use a second PR or a fresh sandbox project. Reject its pending proposal using `node dist/cli.js inbox reject "$ID" --reason "Evidence does not justify this choice"`. Verify the rejected note is absent from ordinary recall. Repeat both imports and confirm `duplicate` with the original IDs. Never archive a note to suppress re-import. Deleted, archived and inaccessible rows may be invisible.

The [automated lifecycle check](../tests/ingest-lifecycle.test.ts) exercises the real memory and inbox paths against a fake Notion client. Run `npm test -- tests/ingest-lifecycle.test.ts`. The [evaluation guide](../evals/ingest/README.md) separates the 24-task controlled coding study, the two sets of labeled PRs, the earlier simulations and the existing retrieval regression suite.

## Interpret the result

| Outcome | Next action |
| --- | --- |
| `preview` | Check the evidence, project and scope. No creation occurred. |
| `created` | Inspect the returned page in the review inbox. |
| `duplicate` | Keep the existing review state, including rejection. |
| `skipped` | Check `no_decision` or `sensitive_source`. No candidate was produced. |
| `needs_review` | Compare existing notes or resolve conflicting or missing context manually. |
| `incomplete` | Fix the missing or changing read. Use a fresh run. |
| `error` | Correct arguments, eligibility, credentials, model setup or invalid extraction before retrying. |
| `write_unknown` | Reconcile the local marker and vault before another create. |

The last three outcomes exit 1. The others exit 0. `--json` produces a single versioned report on stdout after parsing. Diagnostics go to stderr. Markdown presents the same decision and next action.

## Recover an uncertain write

Notion creates page properties and writes Markdown in separate calls. Before creating a page the importer writes a private marker outside the checkout.

```text
~/.local/state/lore/ingest/<scope-hash>/<repoId>-<pr>.pending.json
```

If your home directory is itself a Git repository, run the importer from a separate checkout. Lore creates a private `.gitignore` inside `~/.local/state/lore/ingest` if absent, then verifies that Git ignores the scope directory and tracks no ingest state. Existing ignore files are never overwritten. An `unsafe_state_directory` error stops creation before the Notion write. Check for a nested repository or symlink on the state path and confirm Git is available. Preserve any pending markers.

The scope hash is SHA-256 of the lowercase vault and project IDs without hyphens joined by a colon. The marker stores the source key, revision, normalized body hash, synopsis hash and a page ID when known. Older markers without a synopsis hash still use the body check. It contains no PR text. A process interruption, lost response, missing body or unverifiable readback can leave it behind.

1. Stop other writers. Check the reported ID, exact `ghpr:v1:<repoId>:<pr>` token, project relations, body, evidence and revision in the intended vault. Check archived pages and access restrictions too.
2. A repeat of the explicit write with a pending marker reconciles the visible page under the lock. It cannot create another page while that marker exists. A matching, verified page clears the marker. An unchanged PR returns `duplicate` with the original ID. The verifier recognizes Notion's bold field labels, escaped source keys and automatic links on filenames in Scope when the link target matches the displayed filename. A changed citation, different link target, partial page or ambiguous result still requires inspection. No automatic repair or page deletion occurs.
3. If no matching page is visible, have a human with vault access confirm the actual state. Only after resolving the uncertainty should that operator remove the single matching marker. Keep reviewer edits. Run a scoped preview before any further write.

For scan limits, identity and failure behavior, see the [command contract](cli/contracts/ingest.md).
