import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { lazyZodSchema } from '../../../../shared/schema/lazy-zod-schema'
import { EphemeralVmRecipeResultSchema } from '../../../../shared/remote-runtime/ephemeral-vm-recipes/ephemeral-vm-recipes'
import { writeFileAtomically } from '../../../filesystem/atomic-file-publication'

const WORKER_POOL_STATE_FILE = 'orchestration-worker-pool-state.json'

const MemberSchema = lazyZodSchema(() =>
  z.object({
    pool: z.string(),
    /** The recipe's ORCA_VM_INSTANCE_ID; names the sandbox for every later step. */
    instanceId: z.string(),
    /** Unset while `creating`: the slot is reserved, the sandbox not yet paired. */
    environmentId: z.string().optional(),
    state: z.enum(['creating', 'running', 'suspending', 'suspended', 'resuming']),
    recipeResult: EphemeralVmRecipeResultSchema.optional(),
    createdAt: z.number(),
    /** Last time placement put work on it or saw it busy; idle suspend counts from here. */
    lastBusyAt: z.number()
  })
)

const QueuedStartSchema = lazyZodSchema(() =>
  z.object({
    pool: z.string(),
    queueId: z.string(),
    queuedAt: z.number(),
    /** The caller's request ID, so a replay that already reached the server is not run twice. */
    requestId: z.string(),
    /** The worker-start params as sent, replayed with `on` set to the server placed on. */
    params: z.record(z.string(), z.unknown()),
    lastError: z.string().optional()
  })
)

const StateSchema = lazyZodSchema(() =>
  z.object({ members: z.array(MemberSchema), queue: z.array(QueuedStartSchema) })
)

export type WorkerPoolMember = z.infer<typeof MemberSchema>
export type QueuedWorkerPoolStart = z.infer<typeof QueuedStartSchema>
export type WorkerPoolState = z.infer<typeof StateSchema>

const EMPTY: WorkerPoolState = { members: [], queue: [] }

export function readWorkerPoolState(userDataPath: string): WorkerPoolState {
  const path = join(userDataPath, WORKER_POOL_STATE_FILE)
  if (!existsSync(path)) {
    return EMPTY
  }
  const parsed = StateSchema.safeParse(JSON.parse(readFileSync(path, 'utf8')))
  if (!parsed.success) {
    // A state file we cannot read must not be overwritten blindly: its members are real sandboxes.
    throw new Error(`${WORKER_POOL_STATE_FILE} is unreadable; fix or move it before using pools.`)
  }
  return parsed.data
}

/** Read-modify-write under the caller's lock; returns the new state. */
export function updateWorkerPoolState(
  userDataPath: string,
  change: (state: WorkerPoolState) => WorkerPoolState
): WorkerPoolState {
  const next = change(readWorkerPoolState(userDataPath))
  writeFileAtomically(
    join(userDataPath, WORKER_POOL_STATE_FILE),
    `${JSON.stringify(next, null, 2)}\n`
  )
  return next
}

export function withMember(state: WorkerPoolState, member: WorkerPoolMember): WorkerPoolState {
  return {
    ...state,
    members: [...state.members.filter((m) => m.instanceId !== member.instanceId), member]
  }
}

export function withoutMember(state: WorkerPoolState, instanceId: string): WorkerPoolState {
  return { ...state, members: state.members.filter((m) => m.instanceId !== instanceId) }
}

export function withQueued(state: WorkerPoolState, entry: QueuedWorkerPoolStart): WorkerPoolState {
  return {
    ...state,
    queue: [...state.queue.filter((q) => q.queueId !== entry.queueId), entry]
  }
}

export function withoutQueued(state: WorkerPoolState, queueId: string): WorkerPoolState {
  return { ...state, queue: state.queue.filter((q) => q.queueId !== queueId) }
}

/** One pool operation at a time per process: placement, wake and idle suspend all read-modify-write. */
let chain: Promise<unknown> = Promise.resolve()
export function serializeWorkerPoolOperation<T>(run: () => Promise<T>): Promise<T> {
  const next = chain.then(run, run)
  chain = next.catch(() => undefined)
  return next
}
