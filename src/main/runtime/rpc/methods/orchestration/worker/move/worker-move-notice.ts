import type { OrcaRuntimeService } from '../../../../../orca-runtime'

/** News for the Task's Run: its worker now runs elsewhere. Status mail, never an escalation. */
export function noticeWorkerMoved(
  runtime: Pick<OrcaRuntimeService, 'getOrchestrationDb' | 'notifyMessageArrived'>,
  move: {
    taskId: string
    from: string
    to: string
    target: string
    /** Where it ran before. */
    source: string
    kind: 'moving' | 'resuming'
    generation: number
    /** The archived turn it continues from; null when none was archived and it started over. */
    turn: number | null
  }
): void {
  try {
    const db = runtime.getOrchestrationDb()
    const task = db.getTask(move.taskId)
    if (!task) {
      return
    }
    const id = `msg_move_${move.taskId}_${move.generation}`
    if (db.getMessageById(id)) {
      return
    }
    const what =
      move.turn === null
        ? `It moved from ${move.source} to ${move.target} after ${move.source} stopped responding; no turn of it was archived, so Orca started the Task over there`
        : move.kind === 'resuming'
          ? `It moved from ${move.source} to ${move.target} after ${move.source} stopped responding; Orca resumed it from archived turn ${move.turn}, the newest it could reach (anything after it stayed on ${move.source})`
          : `It moved from ${move.source} to ${move.target} at a turn boundary, from archived turn ${move.turn}`
    const message = db.insertMessage({
      id,
      from: 'orca',
      to: `run:${task.run_id}`,
      subject: `Worker for ${move.taskId} continues as Dispatch ${move.to}`,
      body: `${what}. Dispatch ${move.from} ended; Dispatch ${move.to} continues the same Task, branch and conversation. Address it from now on.`,
      type: 'status',
      priority: 'normal',
      payload: JSON.stringify({ ...move, kind: 'worker_moved', how: move.kind }),
      runId: task.run_id
    })
    runtime.notifyMessageArrived(message.to_handle, message.type)
  } catch (error) {
    console.warn('[orchestration] could not tell the Run its worker moved', move, error)
  }
}
