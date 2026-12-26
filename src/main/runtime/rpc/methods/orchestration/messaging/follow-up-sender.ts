import type { OrchestrationDb } from '../../../../orchestration/db/orchestration-db'

/** A reply sent without --from is stored as from its Run; its worker continues as that Run's coordinator. */
export function followUpSender(
  db: OrchestrationDb,
  message: { from_handle: string; run_id: string }
): string {
  if (message.from_handle !== `run:${message.run_id}`) {
    return message.from_handle
  }
  return db.runs.getRun(message.run_id)?.coordinator_handle ?? message.from_handle
}
