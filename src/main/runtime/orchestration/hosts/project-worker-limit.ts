import type { OrchestrationDb } from '../db/orchestration-db'
import { listActiveHostWork } from '../db/hosts/host-load'
import { hostRepoKey } from '../db/hosts/host-repo-store'
import { listProjectNeeds, readProjectLimit } from '../db/hosts/host-work-needs-store'
import { allHolds } from './host-placement-holds'

/**
 * The project a repo selector names: this coordinator's checkout it is linked to on any host
 * (host-repo-link), so different spellings of one linked repo count as one project; else the
 * normalized selector.
 */
export function projectKeyFor(db: OrchestrationDb, repo: string): string {
  const key = hostRepoKey(repo)
  const row = db.db
    .prepare(
      'SELECT checkout_path FROM host_repo_links WHERE host_repo = ? ORDER BY checkout_path LIMIT 1'
    )
    .get(key)
  return typeof row?.checkout_path === 'string' ? `checkout:${row.checkout_path}` : key
}

/** The project a start counts under for a per-project limit: the repo it names (--repo). */
export function projectKeyOf(db: OrchestrationDb, values: Record<string, unknown>): string | null {
  return typeof values.repo === 'string' && values.repo.trim()
    ? projectKeyFor(db, values.repo)
    : null
}

/** Workers the project runs now on every host and pool, and the starts in flight for it. */
export function projectWorkerCount(db: OrchestrationDb, projectKey: string): number {
  const recorded = listProjectNeeds(db, projectKey)
  const counted = new Set<string>()
  for (const environmentId of new Set(recorded.map((r) => r.environmentId))) {
    const active = listActiveHostWork(db, environmentId)
    const keys = new Set(active.flatMap((w) => (w.requestKey ? [w.requestKey] : [])))
    const dispatches = new Set(active.flatMap((w) => (w.dispatchId ? [w.dispatchId] : [])))
    for (const r of recorded) {
      if (
        r.environmentId === environmentId &&
        (keys.has(r.requestKey) || (r.dispatchId !== null && dispatches.has(r.dispatchId)))
      ) {
        counted.add(r.requestKey)
      }
    }
  }
  const holds = allHolds().filter(
    (h) => h.projectKey === projectKey && !(h.key !== undefined && counted.has(h.key))
  )
  return counted.size + holds.length
}

/** Why the project may not start another worker now (its limit, with numbers), or null. */
export function projectLimitRefusal(db: OrchestrationDb, projectKey: string | null): string | null {
  if (!projectKey) {
    return null
  }
  const max = readProjectLimit(db, projectKey)
  if (max === null) {
    return null
  }
  const running = projectWorkerCount(db, projectKey)
  return running >= max
    ? `project max: ${running} of ${max} workers of ${projectKey} running or starting`
    : null
}
