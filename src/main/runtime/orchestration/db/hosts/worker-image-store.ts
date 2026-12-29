import type { OrchestrationDb } from '../orchestration-db'
import type { WorkerImage } from '../../../../../shared/orchestration/worker-join/worker-join-contract'

/** The one row of `coordinator_worker_image` (schema: worker-join-schema.ts). */

export function readWorkerImage(db: OrchestrationDb): Omit<WorkerImage, 'source'> | null {
  const row = db.db
    .prepare('SELECT image, version FROM coordinator_worker_image WHERE id = 1')
    .get()
  if (!row || typeof row.image !== 'string') {
    return null
  }
  return {
    image: row.image,
    version: typeof row.version === 'string' ? row.version : null
  }
}

/** Sets the image; null clears it. */
export function writeWorkerImage(
  db: OrchestrationDb,
  image: string | null,
  version: string | null
): void {
  if (image === null) {
    db.db.prepare('DELETE FROM coordinator_worker_image WHERE id = 1').run()
    return
  }
  db.db
    .prepare(
      `INSERT INTO coordinator_worker_image (id, image, version) VALUES (1, ?, ?)
       ON CONFLICT(id) DO UPDATE SET image = excluded.image, version = excluded.version,
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`
    )
    .run(image, version)
}
