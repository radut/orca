import { createContext } from 'react'
import {
  readWorkerMoveTargets,
  type WorkerMoveTarget
} from '../../../../../../../shared/orchestration/fleet-dashboard/worker-move-targets'
import type { WorkerDockRowView } from './WorkerDockRow'

/** A computer a worker can move to: this one (`here`) or a paired server. */
export type WorkerDockMoveTarget = WorkerMoveTarget

/** Present where the dock's owner can move its workers; absent, rows offer no Move. */
export type WorkerDockMove = {
  loadTargets: () => Promise<WorkerDockMoveTarget[]>
  move: (row: WorkerDockRowView, to: WorkerDockMoveTarget) => void
}

export const WorkerDockMoveContext = createContext<WorkerDockMove | null>(null)

export const readWorkerDockMoveTargets = readWorkerMoveTargets

/** Present where the dock's owner can start workers as its chat; absent, the panel offers no New worker. */
export type WorkerDockStart = {
  /** Pools a new worker can start in; empty with the worker fleet off or none set up. */
  loadPools: () => Promise<string[]>
  /** Starts a worker as the chat, here or on a pod of `pool`; rejects with the host's reason. */
  start: (spec: string, pool: string | null) => Promise<void>
}

export const WorkerDockStartContext = createContext<WorkerDockStart | null>(null)
