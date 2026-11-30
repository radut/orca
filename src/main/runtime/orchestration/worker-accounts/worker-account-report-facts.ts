import type { OrchestrationDb } from '../db/orchestration-db'

/**
 * The account a usage-limited worker ran on, for its coordinator's report: ids only. A coordinator
 * that gave the worker its login picks the next account from this; usage itself is read only on
 * the coordinator, which owns the refreshable logins.
 */
export function usageLimitAccountFacts(
  db: OrchestrationDb,
  dispatchId: string,
  failureKind: string | undefined
): { account?: { agent: string; accountId: string } } {
  if (failureKind !== 'usageLimitReached') {
    return {}
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the SELECT names exactly these two columns.
  const row = db.db
    .prepare(
      `SELECT json_extract(start_options, '$.account.agent') AS agent,
              json_extract(start_options, '$.account.accountId') AS accountId
       FROM worker_dispatches WHERE dispatch_id = ? AND json_valid(start_options)`
    )
    .get(dispatchId) as { agent: unknown; accountId: unknown } | undefined
  return typeof row?.agent === 'string' && typeof row.accountId === 'string'
    ? { account: { agent: row.agent, accountId: row.accountId } }
    : {}
}
