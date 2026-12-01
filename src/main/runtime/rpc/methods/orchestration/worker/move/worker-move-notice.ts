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
          ? `It moved from ${move.source} to ${move.target} after ${move.source} stopped responding; Orca resumed it from archived turn ${move.turn}, the newest it could reach (anything after it stayed on ${move.source}, including mail you sent it after that turn: send that again)`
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

/** The Run is told once auto-resume stopped trying: the worker stays lost until someone acts. */
export function noticeResumeGaveUp(
  runtime: Pick<OrcaRuntimeService, 'getOrchestrationDb' | 'notifyMessageArrived'>,
  lost: { taskId: string; dispatchId: string; environmentId: string },
  reason: string | undefined
): void {
  try {
    const db = runtime.getOrchestrationDb()
    const task = db.getTask(lost.taskId)
    const id = `msg_resume_gave_up_${lost.dispatchId}`
    if (!task || db.getMessageById(id)) {
      return
    }
    const message = db.insertMessage({
      id,
      from: 'orca',
      to: `run:${task.run_id}`,
      subject: `Worker for ${lost.taskId} was lost and not resumed`,
      body: `Dispatch ${lost.dispatchId} was lost with its server and Orca found no place to resume it${reason ? `: ${reason}` : ''}. Resume it with orca orchestration worker-move --dispatch ${lost.dispatchId} --to <server> --lost, or retry the Task.`,
      type: 'status',
      priority: 'normal',
      payload: JSON.stringify({ kind: 'worker_resume_gave_up', ...lost, reason: reason ?? null }),
      runId: task.run_id
    })
    runtime.notifyMessageArrived(message.to_handle, message.type)
  } catch (error) {
    console.warn('[orchestration] could not tell the Run a lost worker stays lost', lost, error)
  }
}
