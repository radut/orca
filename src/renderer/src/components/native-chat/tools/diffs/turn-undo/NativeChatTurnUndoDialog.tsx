import { useEffect, useState } from 'react'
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
import { DialogCancel } from '@/components/ui/dialog-parts'
import { translate } from '@/i18n/i18n'
import { useTranslate } from '@/i18n/use-translate'
import { callStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-call'
import { cn } from '@/lib/class-names'
import { DiffLineCounts } from '../../../../right-sidebar/source-control/listing/diff-line-counts'
import type {
  AgentSessionTurnUndoFile,
  AgentSessionTurnUndoMode,
  AgentSessionTurnUndoResult
} from '../../../../../../../shared/agent-session/lifecycle/turn-undo/agent-session-turn-undo'
import type { NativeChatTurnUndoSurface } from './native-chat-turn-undo-context'
import {
  sayTurnUndoAction,
  sayTurnUndoDone,
  sayTurnUndoSkip,
  sayTurnUndoUnavailable
} from './native-chat-turn-undo-copy'

export type NativeChatTurnUndoRequest = {
  itemId: string
  files: AgentSessionTurnUndoFile[]
  /** One file of the turn, or all of it. */
  single: boolean
}

function callTurnUndo(
  surface: NativeChatTurnUndoSurface,
  request: NativeChatTurnUndoRequest,
  mode: AgentSessionTurnUndoMode,
  apply: boolean
): Promise<AgentSessionTurnUndoResult> {
  return callStructuredAgentSession<AgentSessionTurnUndoResult>(
    surface.target,
    'agentSession.turnUndo',
    { sessionId: surface.sessionId, itemId: request.itemId, files: request.files, mode, apply }
  )
}

/** Apply Undo or Redo and say what happened; a toast offers Redo after an Undo that wrote. */
async function applyTurnUndo(
  surface: NativeChatTurnUndoSurface,
  request: NativeChatTurnUndoRequest,
  mode: AgentSessionTurnUndoMode
): Promise<void> {
  let result: AgentSessionTurnUndoResult
  try {
    result = await callTurnUndo(surface, request, mode, true)
  } catch {
    result = { ok: false, reason: 'failed' }
  }
  if (!result.ok) {
    toast.error(sayTurnUndoUnavailable(result.reason))
    return
  }
  const changed = result.files.filter((file) => 'action' in file).length
  const skipped = result.files.filter(
    (file) => 'skipped' in file && file.skipped !== 'not-recorded'
  )
  const description = skipped
    .slice(0, 3)
    .map((file) => ('skipped' in file ? `${file.path}: ${sayTurnUndoSkip(file.skipped)}` : ''))
    .join('\n')
  toast[changed > 0 ? 'success' : 'message'](sayTurnUndoDone(mode, changed, skipped.length), {
    ...(description ? { description } : {}),
    ...(result.redoable
      ? {
          duration: 15_000,
          action: {
            label: translate('components.native-chat.turnUndo.redo', 'Redo'),
            onClick: () => void applyTurnUndo(surface, request, 'redo')
          }
        }
      : {})
  })
}

export function NativeChatTurnUndoDialog({
  surface,
  request,
  shownPath,
  onClose
}: {
  surface: NativeChatTurnUndoSurface
  request: NativeChatTurnUndoRequest
  shownPath: (path: string) => string
  onClose: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [preview, setPreview] = useState<AgentSessionTurnUndoResult | null>(null)
  const [applying, setApplying] = useState(false)
  const { target, sessionId, working } = surface
  useEffect(() => {
    let current = true
    callTurnUndo({ target, sessionId, working: false }, request, 'undo', false)
      .catch((): AgentSessionTurnUndoResult => ({ ok: false, reason: 'failed' }))
      .then((result) => current && setPreview(result))
    return () => {
      current = false
    }
  }, [request, sessionId, target])
  const files = preview?.ok ? preview.files : []
  const actionable = files.filter((file) => 'action' in file).length
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="list">
        <DialogHeader>
          <DialogTitle>
            {request.single
              ? t('components.native-chat.turnUndo.titleFile', 'Undo changes to this file?')
              : t('components.native-chat.turnUndo.titleTurn', "Undo this turn's changes?")}
          </DialogTitle>
          <DialogDescription>
            {t(
              'components.native-chat.turnUndo.description',
              'Puts files back as they were before this turn. The chat stays as it is, and the agent is told on its next message. Edits made since then are kept.'
            )}
          </DialogDescription>
        </DialogHeader>
        {preview === null ? (
          <p className="text-sm text-muted-foreground">
            {t('components.native-chat.turnUndo.checking', 'Checking files…')}
          </p>
        ) : !preview.ok ? (
          <p className="text-sm text-muted-foreground">{sayTurnUndoUnavailable(preview.reason)}</p>
        ) : (
          <ul className="scrollbar-sleek max-h-64 space-y-1 overflow-y-auto text-xs">
            {files.map((file) => (
              <li key={file.path} className="flex min-w-0 items-baseline gap-2">
                <span
                  className="min-w-0 flex-1 truncate font-mono text-foreground"
                  title={file.path}
                >
                  {shownPath(file.path)}
                </span>
                <span
                  className={cn(
                    'shrink-0',
                    'skipped' in file ? 'text-muted-foreground' : 'text-foreground'
                  )}
                >
                  {sayTurnUndoAction(file)}
                </span>
                {'action' in file ? (
                  <DiffLineCounts added={file.added} removed={file.removed} />
                ) : null}
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-muted-foreground">
          {t(
            'components.native-chat.turnUndo.recordedOnly',
            "Only changes made through the agent's edit tools are covered. What its shell commands changed may not be."
          )}
        </p>
        <DialogFooter>
          <DialogCancel onClick={onClose}>
            {t('components.native-chat.turnUndo.cancel', 'Cancel')}
          </DialogCancel>
          <Button
            type="button"
            size="sm"
            disabled={actionable === 0 || applying || working}
            onClick={() => {
              setApplying(true)
              void applyTurnUndo(surface, request, 'undo').finally(onClose)
            }}
          >
            {t('components.native-chat.turnUndo.confirm', 'Undo {{count}} files', {
              count: actionable,
              defaultValue_one: 'Undo {{count}} file'
            })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
