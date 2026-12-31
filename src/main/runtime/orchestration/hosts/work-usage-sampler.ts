import type { OrcaRuntimeService } from '../../orca-runtime'
import { parseMemorySnapshotWorktrees } from '../../../../shared/diagnostics/memory-snapshot-worktrees-parse'
import { foldFinishedPeaks, notePeak, usageKind } from '../db/hosts/work-usage-store'
import {
  foldEndedWeightRuns,
  hasOpenWeightRuns,
  noteWeightSample
} from '../db/hosts/work-weight-store'

const SAMPLE_EVERY_MS = 60_000
const SNAPSHOT_TIMEOUT_MS = 8_000
const BYTES_PER_MIB = 1024 * 1024
// A host's report is a claim: no single reading counts above this.
const MAX_SAMPLE_MIB = 64 * 1024
const MAX_SAMPLE_CPU = 256

type SamplerRuntime = Pick<OrcaRuntimeService, 'parts'>

type RunningWork = {
  dispatchId: string
  environmentId: string
  worktreeId: string
  /** Its agent + profile kind; null when an explicit --ram sized it (not a sizing of its kind). */
  kind: string | null
  /** Its weight history run is open. */
  weighed: boolean
}

// Remote Dispatches still running that this coordinator placed by profile or weighs, with the
// workspace the server made for them.
const RUNNING_SQL = `SELECT d.dispatch_id, d.environment_id, d.worktree_id, d.agent,
    MIN(n.profile) AS profile, MAX(w.dispatch_id IS NOT NULL) AS weighed
  FROM remote_dispatches d LEFT JOIN host_work_needs n ON n.dispatch_id = d.dispatch_id
    LEFT JOIN work_weight_runs w ON w.dispatch_id = d.dispatch_id
  WHERE d.worktree_id IS NOT NULL AND d.task_settled_here = 0
    AND (n.profile != 'custom' OR w.dispatch_id IS NOT NULL)
    AND (CASE WHEN d.worker_state IS NULL THEN d.status IN ('pending', 'dispatched')
         ELSE d.worker_state NOT IN ('succeeded', 'failed', 'stopped', 'abandoned') END)
  GROUP BY d.dispatch_id`

function listRunningWork(runtime: SamplerRuntime): RunningWork[] {
  return runtime.parts.orchestration
    .getOrchestrationDb()
    .db.prepare(RUNNING_SQL)
    .all()
    .flatMap((row) =>
      typeof row.dispatch_id === 'string' &&
      typeof row.environment_id === 'string' &&
      typeof row.worktree_id === 'string'
        ? [
            {
              dispatchId: row.dispatch_id,
              environmentId: row.environment_id,
              worktreeId: row.worktree_id,
              kind:
                typeof row.profile === 'string' && row.profile !== 'custom'
                  ? usageKind(typeof row.agent === 'string' ? row.agent : null, row.profile)
                  : null,
              weighed: row.weighed === 1
            }
          ]
        : []
    )
}

/** One pass: each host running such work reports its workspaces' memory; peaks rise, finished
 *  runs move into their kind's history. A host that does not answer is skipped this time. */
export async function sampleWorkUsage(runtime: SamplerRuntime): Promise<void> {
  const running = listRunningWork(runtime)
  const db = runtime.parts.orchestration.getOrchestrationDb()
  const byHost = Map.groupBy(running, (work) => work.environmentId)
  await Promise.all(
    [...byHost].map(async ([environmentId, works]) => {
      try {
        const reply = await runtime.parts.orchestration.callOrchestrationWorkerServer(
          environmentId,
          'diagnostics.memory',
          undefined,
          SNAPSHOT_TIMEOUT_MS
        )
        const usage = new Map(
          (parseMemorySnapshotWorktrees(reply) ?? []).map((w) => [w.worktreeId, w])
        )
        for (const work of works) {
          const seen = usage.get(work.worktreeId)
          if (!seen || seen.memory <= 0) {
            continue
          }
          const ramMib = Math.min(MAX_SAMPLE_MIB, seen.memory / BYTES_PER_MIB)
          if (work.kind) {
            notePeak(db, work.dispatchId, work.kind, ramMib)
          }
          if (work.weighed) {
            noteWeightSample(db, work.dispatchId, ramMib, Math.min(MAX_SAMPLE_CPU, seen.cpu / 100))
          }
        }
      } catch {
        // Unreachable or too old to answer: its work keeps the peak it had.
      }
    })
  )
  foldFinishedPeaks(db, new Set(running.map((work) => work.dispatchId)))
  foldEndedWeightRuns(db)
}

const timers = new WeakMap<object, ReturnType<typeof setTimeout>>()

function hasOpenPeaks(runtime: SamplerRuntime): boolean {
  const db = runtime.parts.orchestration.getOrchestrationDb()
  return !!db.db.prepare('SELECT 1 FROM work_usage_peaks LIMIT 1').get() || hasOpenWeightRuns(db)
}

/** Samples once a minute while such work runs (or a finished run's peak is not yet folded); it
 *  stops by itself when idle, and placing remote work arms it again. */
export function armWorkUsageSampler(runtime: SamplerRuntime): void {
  if (timers.has(runtime)) {
    return
  }
  if (listRunningWork(runtime).length === 0 && !hasOpenPeaks(runtime)) {
    return
  }
  const timer = setTimeout(() => {
    void sampleWorkUsage(runtime)
      .catch((error) => console.warn('[orchestration] Work usage sample failed:', error))
      .finally(() => {
        timers.delete(runtime)
        armWorkUsageSampler(runtime)
      })
  }, SAMPLE_EVERY_MS)
  timer.unref?.()
  timers.set(runtime, timer)
}
