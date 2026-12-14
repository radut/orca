import type { CommandHandler } from '../../dispatch/dispatch'
import { printResult } from '../../output/command-result-output'
import { getOptionalStringFlag, getRequiredStringFlag } from '../../arguments/flags'
import { resolveCoordinatorTerminalHandle } from '../identity/terminal-identity'

// A move seals the worker, copies its last turn and restores it on the target before it answers.
const WORKER_MOVE_TIMEOUT_MS = 15 * 60 * 1000

type WorkerMoveReceipt = {
  moved: true
  from: string
  dispatchId: string
  to: string
  generation: number
}

export const ORCHESTRATION_WORKER_MOVE_HANDLER: Record<string, CommandHandler> = {
  'orchestration worker-move': async ({ flags, client, json, cwd }) => {
    const result = await client.call<WorkerMoveReceipt>(
      'orchestration.workerMove',
      {
        dispatch: getRequiredStringFlag(flags, 'dispatch'),
        to: getRequiredStringFlag(flags, 'to'),
        from: await resolveCoordinatorTerminalHandle(flags, cwd, client),
        repo: getOptionalStringFlag(flags, 'repo'),
        ...(flags.has('force') ? { force: true } : {}),
        ...(flags.has('lost') ? { lost: true } : {})
      },
      { timeoutMs: WORKER_MOVE_TIMEOUT_MS }
    )
    printResult(
      result,
      json,
      (value) =>
        `Moved Dispatch ${value.from} to ${value.to}: it continues as Dispatch ${value.dispatchId}.`
    )
  }
}
