import { normalize, sensitive, type Packet } from "./evidence.js"
import type { Evidence, Lesson } from "./types.js"

const tentative =
  /\b(?:maybe|perhaps|could we|should we|consider(?:ing)?|propos(?:e|ed|al)|suggest(?:ed|ion)?|tentative|we (?:might|could|should|plan to)|if we|might want to|not yet|pending approval|we will|will be|should be|might be|would be|may want|we hope|we intend|would you|can we|let.s|plan to|future work)\b|\?/i
const action =
  /^(?:we (?:kept|chose|retained|used|decided to|adopted|implemented|removed|switched to|added|preserved|rejected|disabled|enabled|use|keep|moved|dropped|changed)|(?:only )?(?:keep|preserve|reject|skip|use|guard|re-?read|require|prevent|propagate|forward|retain|count|check|validate|handle|allow|disable|enable|block|avoid|switch|move|refuse|return|refresh|derive|plan|update|pass|limit|defer|scope|filter|exclude|include|store|deduplicate|read|write|fail|treat|run|delay|remove|prefer|repoint|resolve|route)s?)\s/i
const cause =
  /,?\s+(?:because\s+|so (?:that )?|(?=to (?:prevent|avoid|ensure|protect|preserve|keep|stop)\b))/i
const fields =
  /^(?:[-*] )?\**Decision\**\s*:\s*\**([^\n]+)\n+\s*(?:[-*] )?\**(?:Rationale|Reason|Why)\**\s*:\s*\**([^\n]+)/gim
const consequence =
  /^(?:otherwise\b|without (?:it|this|that)\b|this (?:avoids|prevents|ensures|keeps|allows|stops|protects)\b|previously,? |the alternative\b)/i
const narrative =
  /^(?:[^#.!?]{1,75} now |(?:fix|change|replace|restore|enforce|retry|fall back|maintain|separate|cap|serialize|normalize|isolate|sort|compare|omit|cache|bypass|detect|honor|respect|ensure|send|dedupe|merge|emit|report|track|map|gate|wrap|split|load|apply|persist|recompute|set|add)s? )/i
const problem =
  /^(?:previously|before this (?:fix|change)|without (?:it|this|that)|the old (?:approach|implementation|behavior))\b/i
const status =
  /^(?:(?:the )?(?:tests?|build|checks?|ci|lint|typecheck|validation|suite|coverage)\b(?=[: ]+(?:passed|passing|succeeded|green|ran|completed|is green|run|results?|fixed)\b)|(?:all )?\d+ tests? |(?:npm|pnpm|yarn|bun) |(?:passed|passing|green|done|lgtm)\b)/i

export function reversed(text: string) {
  return /\b(?:revert(?:ed|ing)?|withdrawn|correction|disregard|instead we|(?:we|i) no longer (?:use|keep|want|support|plan|intend|recommend|need|require)|no longer (?:planned|adopted|needed|applicable|valid|recommended|going to)|did(?:n't| not) (?:land|adopt|keep|implement)|decided (?:against|to (?:defer|drop|abandon|postpone|revert))|not (?:adopted|implemented|merged|going to land)|(?:this|that|the) (?:approach|change|decision|proposal|patch) (?:was |is |has been )?(?:dropped|deferred|abandoned|rejected|postponed)|we (?:dropped|abandoned|deferred|postponed) (?:it|this|that)\b|(?:dropped|abandoned|deferred|postponed|removed) (?:that|the|this) (?:approach|change|proposal|decision|implementation)|still unresolved|superseded(?! by (?:a )?(?:force[- ]?push|new head|new commit)))\b/i.test(
    text
  )
}

export function confirmed(text: string) {
  return (
    !tentative.test(text) &&
    !reversed(text) &&
    /^(?:(?:we|i) (?:kept|chose|decided to|adopted|implemented|retained|removed|switched|added|used|preserved|enabled|disabled|fixed|applied)|(?:this (?:was )?)?(?:implemented|landed|shipped|adopted|fixed in|merged in|resolved in|done in|applied in))\b/i.test(
      text
    )
  )
}

function sentences(text: string) {
  return text
    .split(/(?<=[.!?])\s+|\n+(?!because\b|so (?:that\b)?|to (?:prevent|avoid|ensure)\b)/i)
    .map((s) => s.replace(/^(?:[-*+] |\d+[.)] )/, "").trim())
    .filter(Boolean)
}

export function usable(s: string) {
  return (
    s.length >= 4 &&
    s.length <= 240 &&
    normalize(s) === s &&
    !tentative.test(s) &&
    !status.test(s) &&
    !reversed(s) &&
    !/https?:\/\/|ghpr:v1:|sha256:|^#|^\[[ x]\]/i.test(s) &&
    !sensitive(s)
  )
}

function sameThread(a: Evidence, b: Evidence) {
  return (
    a.kind === "inline" &&
    b.kind === "inline" &&
    (a.parentId ?? a.id) === (b.parentId ?? b.id) &&
    (!a.path || !b.path || a.path === b.path)
  )
}

type Passage = { lesson: Lesson; explicit: boolean }
export function passages({ excerpts }: Packet) {
  const found: Passage[] = []
  for (const e of excerpts) {
    if (e.state === "CHANGES_REQUESTED" || e.state === "DISMISSED") continue
    const lines = sentences(e.text)
    const add = (
      choice: string,
      reason: string,
      quote: string,
      explicit = true,
      why = e
    ) => {
      if (
        !usable(choice) ||
        !usable(reason) ||
        choice.toLowerCase() === reason.toLowerCase()
      )
        return
      const citations =
        e === why && quote && e.text.includes(quote) && quote.length <= 240
          ? [{ evidenceId: e.id, excerpt: quote }]
          : [
              { evidenceId: e.id, excerpt: choice },
              { evidenceId: why.id, excerpt: reason },
            ]
      if (e.kind !== "pr" && (e !== why || !confirmed(choice))) {
        const resolution = excerpts.find(
          (r) =>
            r.id !== e.id &&
            r.id !== why.id &&
            r.at >= e.at &&
            r.at >= why.at &&
            sameThread(e, r) &&
            r.state !== "DISMISSED" &&
            r.state !== "CHANGES_REQUESTED" &&
            usable(r.text) &&
            confirmed(r.text)
        )
        if (!resolution) return
        citations.push({ evidenceId: resolution.id, excerpt: resolution.text })
      }
      const label = choice.replace(/^We /i, "").replace(/^./, (s) => s.toUpperCase())
      const title =
        label.length <= 100
          ? label
          : label
              .slice(0, 100)
              .replace(/\s+\S*$/, "")
              .trim()
      found.push({ explicit, lesson: { title, choice, reason, citations } })
    }
    for (const match of e.text.matchAll(fields))
      add(match[1].trim(), match[2].trim(), match[0].trim())
    for (const [index, line] of lines.entries()) {
      if (
        tentative.test(line) ||
        /^(?:we |i )?(?:did not|didn.t|never|do not|don.t)\b/i.test(line)
      )
        continue
      const explicit = action.test(line.replace(/^(?:when|if) [^,]+, /i, ""))
      if (!explicit && (e.kind !== "pr" || !narrative.test(line))) continue
      const cut = cause.exec(line)
      const next = lines[index + 1]
      const previous = lines[index - 1]
      if (cut) {
        const choice = line.slice(0, cut.index).trim()
        const reason = line.slice(cut.index + cut[0].length).trim()
        const replacement = next?.match(/^Instead of .+?, (.+?\bnow\b.+)$/i)
        if (
          replacement &&
          usable(replacement[1]) &&
          /^(?:update|change|fix|replace)\b/i.test(choice)
        ) {
          add(replacement[1], reason, "", false)
          continue
        }
        add(choice, reason, line, explicit)
      } else if (next && consequence.test(next)) {
        add(line, next, "", false)
      } else if (previous && e.kind === "pr" && problem.test(previous)) {
        add(line, previous, "", false)
      } else if (e.kind === "inline") {
        for (const why of excerpts) {
          if (
            why.id !== e.id &&
            why.state !== "DISMISSED" &&
            why.state !== "CHANGES_REQUESTED" &&
            why.at >= e.at &&
            sameThread(e, why) &&
            consequence.test(why.text)
          )
            add(line, why.text, "", false, why)
        }
      }
    }
  }
  return found
}
