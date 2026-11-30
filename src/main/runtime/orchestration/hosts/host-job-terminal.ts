import type { OrcaRuntimeService } from '../../orca-runtime'
import { COORDINATOR_HOST_ID } from '../../../../shared/orchestration/hosts/host-registry-contract'

/** What a job needs of its host's terminals, here or on a paired server. */
export type JobTerminalCalls = {
  create(input: {
    worktree: string
    command: string
    title: string
    jobId: string
  }): Promise<string>
  /** Waits up to timeoutMs for the command to end: its exit code, or null if still running. */
  waitExit(handle: string, timeoutMs: number): Promise<{ exited: boolean; exitCode: number | null }>
  tail(handle: string, lines: number): Promise<string[]>
}

// Room for the answer after a remote wait that ran its full time.
const CALL_MARGIN_MS = 10_000
const CREATE_TIMEOUT_MS = 60_000

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function field(value: unknown, key: string): unknown {
  return isRecord(value) ? value[key] : undefined
}

function exitOf(wait: unknown): { exited: boolean; exitCode: number | null } {
  const code = field(wait, 'exitCode')
  return {
    exited: field(wait, 'satisfied') === true,
    exitCode: typeof code === 'number' ? code : null
  }
}

function tailOf(read: unknown): string[] {
  const tail = field(read, 'tail')
  return Array.isArray(tail) ? tail.filter((line): line is string => typeof line === 'string') : []
}

function localCalls(runtime: OrcaRuntimeService): JobTerminalCalls {
  return {
    create: async ({ worktree, command, title }) =>
      (await runtime.createTerminal(worktree, { command, title })).handle,
    waitExit: async (handle, timeoutMs) =>
      exitOf(await runtime.waitForTerminal(handle, { condition: 'exit', timeoutMs })),
    tail: async (handle, lines) => tailOf(await runtime.readTerminal(handle, { limit: lines }))
  }
}

function remoteCalls(runtime: OrcaRuntimeService, environmentId: string): JobTerminalCalls {
  const call = (method: string, params: unknown, timeoutMs: number) =>
    runtime.callOrchestrationWorkerServer(environmentId, method, params, timeoutMs)
  return {
    create: async ({ worktree, command, title, jobId }) => {
      const created = await call(
        'terminal.create',
        // The job ID makes a retried create find the terminal the first one made.
        {
          worktree,
          command,
          title,
          keepOpen: true,
          clientMutationId: jobId,
          reconcileExisting: true
        },
        CREATE_TIMEOUT_MS
      )
      const handle = field(field(created, 'terminal'), 'handle')
      if (typeof handle !== 'string') {
        throw new Error('The host created no terminal for the job.')
      }
      return handle
    },
    waitExit: async (handle, timeoutMs) =>
      exitOf(
        field(
          await call(
            'terminal.wait',
            { terminal: handle, for: 'exit', timeoutMs },
            timeoutMs + CALL_MARGIN_MS
          ),
          'wait'
        )
      ),
    tail: async (handle, lines) =>
      tailOf(
        field(
          await call('terminal.read', { terminal: handle, limit: lines }, CALL_MARGIN_MS),
          'terminal'
        )
      )
  }
}

export function jobTerminalCalls(
  runtime: OrcaRuntimeService,
  environmentId: string
): JobTerminalCalls {
  return environmentId === COORDINATOR_HOST_ID
    ? localCalls(runtime)
    : remoteCalls(runtime, environmentId)
}

/** The command as typed into the host's shell, ending the shell with the command's own status. */
export function jobShellCommand(command: string, os: string | null): string | null {
  if (os === 'win32') {
    return null
  }
  return `${command}; exit`
}
