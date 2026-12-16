import { createContext } from 'react'
import { z } from 'zod'
import { lazyZodSchema } from '../../../../../../../shared/schema/lazy-zod-schema'
import type { WorkerDockRowView } from './WorkerDockRow'

/** A computer a worker can move to: this one (`here`) or a paired server. */
export type WorkerDockMoveTarget = { id: string; name: string | null }

/** Present where the dock's owner can move its workers; absent, rows offer no Move. */
export type WorkerDockMove = {
  loadTargets: () => Promise<WorkerDockMoveTarget[]>
  move: (row: WorkerDockRowView, to: WorkerDockMoveTarget) => void
}

export const WorkerDockMoveContext = createContext<WorkerDockMove | null>(null)

const MoveTargetsAnswer = lazyZodSchema(() =>
  z.object({ targets: z.array(z.object({ id: z.string(), name: z.string().nullable() })) })
)

export function readWorkerDockMoveTargets(answer: unknown): WorkerDockMoveTarget[] {
  const parsed = MoveTargetsAnswer.safeParse(answer)
  return parsed.success ? parsed.data.targets : []
}
