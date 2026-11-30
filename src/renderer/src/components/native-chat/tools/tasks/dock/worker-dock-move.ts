import { createContext } from 'react'
import type { WorkerDockRowView } from './WorkerDockRow'

/** A computer a worker can move to: this one (`here`) or a paired server. */
export type WorkerDockMoveTarget = { id: string; name: string | null }

/** Present where the dock's owner can move its workers; absent, rows offer no Move. */
export type WorkerDockMove = {
  loadTargets: () => Promise<WorkerDockMoveTarget[]>
  move: (row: WorkerDockRowView, to: WorkerDockMoveTarget) => void
}

export const WorkerDockMoveContext = createContext<WorkerDockMove | null>(null)

export function readWorkerDockMoveTargets(answer: unknown): WorkerDockMoveTarget[] {
  const targets = answer && typeof answer === 'object' ? Reflect.get(answer, 'targets') : undefined
  if (!Array.isArray(targets)) {
    return []
  }
  return targets.flatMap((target: unknown) => {
    const id = target && typeof target === 'object' ? Reflect.get(target, 'id') : null
    const name = target && typeof target === 'object' ? Reflect.get(target, 'name') : null
    return typeof id === 'string' ? [{ id, name: typeof name === 'string' ? name : null }] : []
  })
}
