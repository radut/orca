import type { OrcaRuntimeService } from '../../../../../orca-runtime'

/** News for the Task's Run: its worker now runs elsewhere. Status mail, never an escalation. */
export function noticeWorkerMoved(
  runtime: Pick<OrcaRuntimeService, 'getOrchestrationDb' | 'notifyMessageArrived'>,
  move: {
    taskId: string
    from: string
    to: string
    target: string
    kind: 'moving' | 'resuming'
    generation: number
    /** The archived turn it continues from. */
    turn: number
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
      move.kind === 'resuming'
        ? `Its server was lost or went away, so Orca resumed it on ${move.target} from archived turn ${move.turn} (the newest this Orca could reach; anything after it stayed on that host)`
        : `It was moved to ${move.target} at a turn boundary, from archived turn ${move.turn}`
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
