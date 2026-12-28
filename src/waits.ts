// What a text of a plan waits for, read from its words alone: a yes of the person to prod.
import { DOC_READ, DOC_RUN, LIVE } from './legacy.mjs'

// a step that names prod waits for the person: word-bounded, so "product" passes
export const RUN_PROD = new RegExp(`\\bprod(?:uction)?\\b|\\b${LIVE}|\\bdeploy`, 'i')
// the name of a document a step only reads or edits is no prod step: "read docs/prod-x.md" goes. Only a local .md path is left out,
// and only when a reading word governs it and nothing says to carry it out: a step in doubt waits. A script, a remote path
// (prod:/x.md, a URL) and every other word of the step still count
export const DOC = /(?<![^\s"'`()[\],;|])(?:[a-z]:)?[^\s"'`()[\],;|:]*\.md(?![\w-]|[./\\]\w)/gi
const READS = 'read|reread|reading|grep|rg|cat|head|tail|sed|view|see|look|check|review|compare|search|summari[sz]e|update|edit|write|rewrite|fix|correct|add|create|draft|commit|rename|link|translate'
const DOES = 'run|running|follow|following|execute|apply|perform|carry|do|go|work|walk|step|complete|finish|start|begin|use|using|per'
const READ_BEFORE = new RegExp(`\\b(?:${READS})\\b`, 'i')
const DO_BEFORE = new RegExp(`\\b(?:${DOES})\\b`, 'i')
// "run grep -n x docs/prod-x.md" reads
const RUN_READ = new RegExp(`\\brun\\s+(?=(?:${READS})\\b)`, 'gi')
const READ_AFTER = new RegExp(`^[^.;,]{0,40}?[^\\p{L}\\p{N}](?:${DOC_READ})`, 'iu')
// "then run the tests" is other work; "carry it out" is not
const DO_AFTER = new RegExp(`\\b(?:${DOES})\\s+(?:out\\s+|through\\s+)?(?:it|them|each|every|all|its|those|these|that|this|what|the\\s+(?:steps?|runbook|checklist|commands?|procedure))\\b|(?:${DOC_RUN})`, 'iu')
const GOES_LIVE = /\b(?:ship|releas|launch|publish|migrat|roll(?:ing)?[ -]?out|cut[ -]?over|go(?:es|ing)?[ -]live)/i
const CLAUSE = /[.;,]\s|\b(?:then|and)\b/i
function onlyRead(before: string, after: string): boolean {
  const clause = (before.replace(/"[^"]*"/g, ' ').split(CLAUSE).pop() ?? '').replace(RUN_READ, ' ')
  if (DO_BEFORE.test(clause) || DO_AFTER.test(after)) return false
  return READ_BEFORE.test(clause) || READ_AFTER.test(after)
}
// the plan's own name, bare or under .task/, never counts, whatever stands before it: the plan is what Auto runs
export const namesProd = (step: string, file: string | null): boolean => {
  const name = file === null ? null : file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const rest = name === null ? step : step.replace(new RegExp(`(?:(?<![\\w.-])\\.task[\\\\/]|(?<![\\w.\u00b7/\\\\-]))${name}(?![\\w\u00b7-]|[./\\\\]\\w)`, 'g'), ' ')
  if (!RUN_PROD.test(rest)) return false
  if (GOES_LIVE.test(rest.replace(DOC, ' '))) return true
  return RUN_PROD.test(rest.replace(DOC, (doc: string, at: number) => (onlyRead(rest.slice(0, at), rest.slice(at + doc.length)) ? ' ' : doc)))
}
