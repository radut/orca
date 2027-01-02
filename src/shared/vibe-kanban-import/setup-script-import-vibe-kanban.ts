import type { SetupScriptImportCandidate } from '../workspace-setup/setup-script-imports'
import { normalizeSetupScriptImportCommand } from '../workspace-setup/setup-script-import-command-limits'
import type { VibeKanbanRepo } from './vibe-kanban-snapshot'

// cleanup runs after every agent turn and dev/copy have no setup-script equivalent; list them as skipped.
const UNSUPPORTED_FIELDS = [
  ['cleanupScript', 'cleanup_script'],
  ['devServerScript', 'dev_server_script'],
  ['copyFiles', 'copy_files']
] as const

export function buildVibeKanbanSetupCandidate(
  repo: Pick<
    VibeKanbanRepo,
    'setupScript' | 'archiveScript' | 'cleanupScript' | 'devServerScript' | 'copyFiles'
  > & { parallelSetupScript: boolean }
): SetupScriptImportCandidate | null {
  const setup = normalizeSetupScriptImportCommand(repo.setupScript ?? '')
  if (!setup) {
    return null
  }
  const unsupportedFields: string[] = UNSUPPORTED_FIELDS.filter(([key]) =>
    Boolean(repo[key]?.trim())
  ).map(([, field]) => field)
  if (repo.parallelSetupScript) {
    unsupportedFields.push('parallel_setup_script')
  }
  return {
    provider: 'vibe-kanban',
    label: 'Vibe Kanban',
    files: [],
    setup,
    archive: normalizeSetupScriptImportCommand(repo.archiveScript ?? '') || undefined,
    unsupportedFields
  }
}
