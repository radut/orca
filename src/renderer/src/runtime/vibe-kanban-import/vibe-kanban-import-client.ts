// vibeKanbanImport.*: read and import a host's Vibe Kanban database on that host's own runtime.
import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'
import type { VibeKanbanImportPreviewReply } from '../../../../shared/vibe-kanban-import/vibe-kanban-import-plan'
import type { VibeKanbanImportResult } from '../../../../shared/vibe-kanban-import/vibe-kanban-import-result'
import { callRuntimeRpc } from '../rpc/calls/runtime-rpc-call'
import { ipcOrRuntimeTargetForHostId } from '../rpc/targets/runtime-client-target'

const IMPORT_TIMEOUT_MS = 120_000

function hostTarget(hostId: ExecutionHostId) {
  const target = ipcOrRuntimeTargetForHostId(hostId)
  if (!target) {
    throw new Error('This host has no Orca runtime to read Vibe Kanban from.')
  }
  return target
}

function sourceParams(databasePath: string): { databasePath?: string } {
  return databasePath.trim() ? { databasePath: databasePath.trim() } : {}
}

export function previewVibeKanbanImport(
  hostId: ExecutionHostId,
  databasePath: string
): Promise<VibeKanbanImportPreviewReply> {
  return callRuntimeRpc<VibeKanbanImportPreviewReply>(
    hostTarget(hostId),
    'vibeKanbanImport.preview',
    sourceParams(databasePath),
    {
      timeoutMs: 30_000
    }
  )
}

export function applyVibeKanbanImport(
  hostId: ExecutionHostId,
  databasePath: string
): Promise<VibeKanbanImportResult> {
  return callRuntimeRpc<VibeKanbanImportResult>(
    hostTarget(hostId),
    'vibeKanbanImport.apply',
    sourceParams(databasePath),
    {
      timeoutMs: IMPORT_TIMEOUT_MS
    }
  )
}
