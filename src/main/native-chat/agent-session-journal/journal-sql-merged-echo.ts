import type Database from '../../sqlite/sync-database'
import type {
  AgentJournalAcceptanceReceipt,
  AgentJournalMessageItem,
  AgentJournalSubmission
} from '../../../shared/agent-session/journal/agent-session-journal-types'
import { agentJournalSubmissionKey } from '../../../shared/agent-session/journal/agent-session-journal-item-key'
import { agentSessionSendBodyFingerprint } from '../../../shared/agent-session/requests/structured-agent-session-send-mutation'
import { isWriteFailureSubmission } from '../../../shared/agent-session/requests/structured-agent-session-dispatch-rejection'
import type { JournalItemRow } from './durable-rows/journal-row-schema'
import {
  acceptJournalSqlMessageEcho,
  matchJournalSqlMessageEcho
} from './journal-sql-message-effects'

// Bounds the split search; a merged record carries a handful of short prompts.
const MAX_MERGED_CANDIDATES = 16
const MAX_MERGED_LINES = 200

type Candidate = { submission: AgentJournalSubmission; fingerprint: string }

/** Claude Code delivers prompts queued during a turn as one user record, joined by newlines:
 *  the consecutive open sends it carries, in send order, or none. */
function matchJournalSqlMergedEcho(
  db: Database.Database,
  prefix: readonly [string, string],
  body: AgentJournalMessageItem,
  contextBoundary: number
): AgentJournalSubmission[] {
  const block = body.blocks.length === 1 ? body.blocks[0] : undefined
  if (block?.type !== 'text' || typeof block.text !== 'string' || !block.text.includes('\n')) {
    return []
  }
  const text = block.text
  if (text.split('\n').length > MAX_MERGED_LINES) {
    return []
  }
  const candidates: Candidate[] = []
  for (const row of db
    .prepare(`SELECT attempt.payload_json, attempt.fingerprint FROM journal_submission_attempts AS attempt
      JOIN journal_items AS item ON item.session_id=attempt.session_id AND item.epoch=attempt.epoch AND item.item_id=attempt.item_id
      WHERE attempt.session_id=? AND attempt.epoch=? AND attempt.current=1
        AND attempt.dispatch_state<>'rejected'
        AND (?=0 OR COALESCE(attempt.accepted_sequence,0)>?)
        AND attempt.echo_observed=0
      ORDER BY attempt.submitted_at, attempt.ordinal LIMIT ?`)
    .iterate(...prefix, contextBoundary, contextBoundary, MAX_MERGED_CANDIDATES)) {
    const submission: AgentJournalSubmission = JSON.parse(String(row.payload_json))
    if (!isWriteFailureSubmission(submission)) {
      candidates.push({ submission, fingerprint: String(row.fingerprint) })
    }
  }
  if (candidates.length < 2) {
    return []
  }
  const fingerprints = new Map<string, string>()
  const fingerprintOf = (start: number, end: number): string => {
    const key = `${start}:${end}`
    let fingerprint = fingerprints.get(key)
    if (fingerprint === undefined) {
      const segment = { ...block, text: text.slice(start, end) }
      fingerprint = agentSessionSendBodyFingerprint(prefix[0], { ...body, blocks: [segment] })
      fingerprints.set(key, fingerprint)
    }
    return fingerprint
  }
  // Each send is one segment ending at a line break; segments are joined by "\n" or "\n\n".
  const covers = (start: number, index: number): number => {
    const candidate = candidates[index]
    if (!candidate) {
      return 0
    }
    for (let end = text.indexOf('\n', start); ; end = text.indexOf('\n', end + 1)) {
      const stop = end === -1 ? text.length : end
      if (fingerprintOf(start, stop) === candidate.fingerprint) {
        if (stop === text.length) {
          return 1
        }
        for (const next of text[stop + 1] === '\n' ? [stop + 2, stop + 1] : [stop + 1]) {
          const rest = covers(next, index + 1)
          if (rest > 0) {
            return rest + 1
          }
        }
      }
      if (end === -1) {
        return 0
      }
    }
  }
  for (let first = 0; first < candidates.length - 1; first++) {
    const count = covers(0, first)
    if (count >= 2) {
      return candidates.slice(first, first + count).map((candidate) => candidate.submission)
    }
  }
  return []
}

/** The sends one provider user record echoes: its exact match, else the queued sends it merged. */
export function matchJournalSqlMessageEchoes(
  db: Database.Database,
  prefix: readonly [string, string],
  body: AgentJournalMessageItem,
  contextBoundary: number
): AgentJournalSubmission[] {
  const exact = matchJournalSqlMessageEcho(db, prefix, body, contextBoundary)
  return exact ? [exact] : matchJournalSqlMergedEcho(db, prefix, body, contextBoundary)
}

/** The record's item aliases the first send; a merged record also accepts the sends after it. */
export function acceptJournalSqlMessageEchoes(
  db: Database.Database,
  prefix: readonly [string, string],
  rawId: string,
  itemId: string,
  row: JournalItemRow,
  echoes: readonly AgentJournalSubmission[]
): AgentJournalAcceptanceReceipt[] {
  const [first, ...rest] = echoes
  return [
    acceptJournalSqlMessageEcho(db, prefix, rawId, itemId, row, first),
    ...rest.map((submission) =>
      acceptJournalSqlMessageEcho(
        db,
        prefix,
        rawId,
        agentJournalSubmissionKey(submission.clientMessageId),
        row,
        submission
      )
    )
  ].filter((receipt) => receipt !== undefined)
}
