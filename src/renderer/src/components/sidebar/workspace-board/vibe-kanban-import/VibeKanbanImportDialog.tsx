import React, { useEffect, useMemo, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { DialogCancel, DialogError } from '@/components/ui/dialog-parts'
import { Input } from '@/components/ui/input'
import { HostCombobox } from '@/components/host-picker/HostCombobox'
import { useMountedRef } from '@/hooks/useMountedRef'
import { useTranslate } from '@/i18n/use-translate'
import {
  applyVibeKanbanImport,
  previewVibeKanbanImport
} from '@/runtime/vibe-kanban-import/vibe-kanban-import-client'
import {
  toRuntimeExecutionHostId,
  type ExecutionHostId
} from '../../../../../../shared/execution-host/execution-host'
import type { VibeKanbanImportPreviewReply } from '../../../../../../shared/vibe-kanban-import/vibe-kanban-import-plan'
import type { VibeKanbanImportResult } from '../../../../../../shared/vibe-kanban-import/vibe-kanban-import-result'
import { translateWorkspaceBoardStatusLabel } from '../../workspace-status/presentation/workspace-board-status-label'
import { VibeKanbanImportPreviewView } from './VibeKanbanImportPreviewView'
import { VibeKanbanImportResultView } from './VibeKanbanImportResultView'
import { useAppStoreKey } from '@/store/use-app-store-keys'

type Phase =
  | { kind: 'loading' }
  | { kind: 'preview'; reply: VibeKanbanImportPreviewReply }
  | { kind: 'importing'; reply: VibeKanbanImportPreviewReply }
  | { kind: 'done'; result: VibeKanbanImportResult }
  | { kind: 'error'; message: string }

const LOCAL_HOST_ID: ExecutionHostId = 'local'

export type VibeKanbanImportDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
}

/** Null while closed, so the board pays nothing for it. */
export default function VibeKanbanImportDialog(
  props: VibeKanbanImportDialogProps
): React.JSX.Element | null {
  return props.open ? <VibeKanbanImportDialogOpen {...props} /> : null
}

function VibeKanbanImportDialogOpen({
  onOpenChange
}: VibeKanbanImportDialogProps): React.JSX.Element {
  const t = useTranslate()
  const mountedRef = useMountedRef()
  // Only Orca runtimes can open SQLite; SSH-only hosts have none.
  const runtimeEnvironments = useAppStoreKey('runtimeEnvironments')
  const hosts = useMemo(
    () => [
      {
        id: LOCAL_HOST_ID,
        label: t('vibeKanbanImport.thisComputer', 'This computer')
      },
      ...runtimeEnvironments.map((environment) => ({
        id: toRuntimeExecutionHostId(environment.id),
        label: environment.name
      }))
    ],
    [runtimeEnvironments, t]
  )
  const [source, setSource] = useState({ hostId: LOCAL_HOST_ID, databasePath: '' })
  const [pathDraft, setPathDraft] = useState('')
  const [reloads, setReloads] = useState(0)
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' })

  useEffect(() => {
    let cancelled = false
    setPhase({ kind: 'loading' })
    previewVibeKanbanImport(source.hostId, source.databasePath).then(
      (reply) => !cancelled && setPhase({ kind: 'preview', reply }),
      (error: unknown) =>
        !cancelled &&
        setPhase({ kind: 'error', message: error instanceof Error ? error.message : String(error) })
    )
    return () => {
      cancelled = true
    }
  }, [source, reloads])

  const lookAgain = (): void => {
    setSource((current) => ({ ...current, databasePath: pathDraft }))
    setReloads((count) => count + 1)
  }

  const runImport = async (reply: VibeKanbanImportPreviewReply): Promise<void> => {
    setPhase({ kind: 'importing', reply })
    try {
      const result = await applyVibeKanbanImport(source.hostId, source.databasePath)
      if (!mountedRef.current) {
        return
      }
      setPhase({ kind: 'done', result })
      toast.success(t('vibeKanbanImport.toast.done', 'Imported from Vibe Kanban'))
    } catch (error) {
      if (mountedRef.current) {
        setPhase({ kind: 'error', message: error instanceof Error ? error.message : String(error) })
      }
    }
  }

  const reply = phase.kind === 'preview' || phase.kind === 'importing' ? phase.reply : null
  const busy = phase.kind === 'importing'
  const statusLabel = (statusId: string): string => {
    const status =
      reply?.status === 'ok'
        ? reply.boardStatuses.find((candidate) => candidate.id === statusId)
        : undefined
    return status ? translateWorkspaceBoardStatusLabel(status, t) : statusId
  }
  const canImport =
    reply?.status === 'ok' &&
    (reply.repos.some((repo) => !repo.missing) || reply.workspaceCount > 0)

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent size="list" surface="security" scrollable busy={busy}>
        <DialogHeader>
          <DialogTitle>{t('vibeKanbanImport.title', 'Import from Vibe Kanban')}</DialogTitle>
          <DialogDescription>
            {t(
              'vibeKanbanImport.description',
              "Adds Vibe Kanban's projects, setup scripts and existing worktrees to Orca. Nothing is copied or moved, and Vibe Kanban's files are only read."
            )}
          </DialogDescription>
        </DialogHeader>

        {hosts.length > 1 ? (
          <HostCombobox
            value={source.hostId}
            onChange={(id) => {
              const host = hosts.find((candidate) => candidate.id === id)
              if (host) {
                setPathDraft('')
                setSource({ hostId: host.id, databasePath: '' })
              }
            }}
            options={hosts}
            size="sm"
            disabled={busy}
            ariaLabel={t('vibeKanbanImport.host', 'Computer that ran Vibe Kanban')}
          />
        ) : null}

        {phase.kind === 'loading' ? (
          <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" />
            {t('vibeKanbanImport.loading', 'Looking for Vibe Kanban…')}
          </div>
        ) : null}

        {reply?.status === 'ok' ? (
          <VibeKanbanImportPreviewView preview={reply} statusLabel={statusLabel} />
        ) : null}

        {reply && reply.status !== 'ok' ? (
          <div className="flex flex-col gap-2">
            <p className="text-[13px] text-foreground">
              {reply.status === 'not_found'
                ? t(
                    'vibeKanbanImport.notFound',
                    'No Vibe Kanban database on this computer. If you moved it, enter the path to db.v2.sqlite.'
                  )
                : reply.message}
            </p>
            <p
              className="truncate font-mono text-[11px] text-muted-foreground"
              title={reply.databasePath}
            >
              {reply.databasePath}
            </p>
            <div className="flex items-center gap-2">
              <Input
                value={pathDraft}
                onChange={(event) => setPathDraft(event.target.value)}
                placeholder={reply.databasePath}
                aria-label={t('vibeKanbanImport.pathLabel', 'Path to db.v2.sqlite')}
                variant="code"
              />
              <Button type="button" variant="outline" size="sm" onClick={lookAgain}>
                {t('vibeKanbanImport.lookAgain', 'Look again')}
              </Button>
            </div>
          </div>
        ) : null}

        {phase.kind === 'done' ? <VibeKanbanImportResultView result={phase.result} /> : null}

        {phase.kind === 'error' ? (
          <DialogError onRetry={lookAgain}>{phase.message}</DialogError>
        ) : null}

        <DialogFooter>
          {phase.kind === 'done' ? (
            <Button type="button" size="sm" onClick={() => onOpenChange(false)}>
              {t('vibeKanbanImport.close', 'Done')}
            </Button>
          ) : (
            <>
              <DialogCancel />
              <Button
                type="button"
                size="sm"
                disabled={!canImport || busy}
                onClick={() => reply && void runImport(reply)}
              >
                {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
                {busy
                  ? t('vibeKanbanImport.importing', 'Importing…')
                  : t('vibeKanbanImport.import', 'Import')}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
