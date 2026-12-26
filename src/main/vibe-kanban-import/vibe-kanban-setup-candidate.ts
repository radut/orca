import { normalizeRuntimePathForComparison } from '../../shared/file-access/cross-platform-path'
import type { SetupScriptImportCandidate } from '../../shared/workspace-setup/setup-script-imports'
import { buildVibeKanbanSetupCandidate } from '../../shared/workspace-setup/setup-script-import-vibe-kanban'
import { readVibeKanbanSnapshotFromWorker } from '../foreign-sqlite-readers/foreign-sqlite-reader-spawn'
import { defaultVibeKanbanDatabasePath } from './vibe-kanban-database-location'

/** The setup script Vibe Kanban kept for this checkout, offered by the sidebar's setup card. */
export async function readVibeKanbanSetupCandidate(
  repoPath: string
): Promise<SetupScriptImportCandidate | null> {
  const read = await readVibeKanbanSnapshotFromWorker(defaultVibeKanbanDatabasePath(), true)
  if (read.status !== 'ok') {
    return null
  }
  const key = normalizeRuntimePathForComparison(repoPath)
  const repo = read.snapshot.repos.find(
    (candidate) => normalizeRuntimePathForComparison(candidate.path) === key
  )
  return repo ? buildVibeKanbanSetupCandidate(repo) : null
}
