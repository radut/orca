import type Database from '../../../sqlite/sync-database'

export type JournalScheduledSend = { sessionId: string; messageId: string; holdReason: string }

/** Waiting cards held for a time or for memory, at each chat's current epoch, earliest first;
 *  a bounded page. */
export function readJournalSqlScheduledSends(db: Database.Database): JournalScheduledSend[] {
  return db
    .prepare(
      `SELECT q.session_id, q.message_id, json_extract(q.payload_json,'$.holdReason') AS hold
      FROM journal_queue_cards AS q
      JOIN journal_chat_state AS c ON c.session_id=q.session_id AND c.epoch=q.epoch
      WHERE q.state='waiting' AND json_valid(q.payload_json)
        AND (hold GLOB 'scheduled:*' OR hold GLOB 'memory_low:*')
      ORDER BY CAST(substr(hold, instr(hold, ':') + 1) AS INTEGER)
      LIMIT 256`
    )
    .all()
    .map((row) => ({
      sessionId: String(row.session_id),
      messageId: String(row.message_id),
      holdReason: String(row.hold)
    }))
}
