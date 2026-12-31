import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import type {
  BringChangesInMode,
  BringChangesInRequest,
  BringChangesInResult
} from '../../../../../../shared/git/worktrees/bring-changes-in'
import { applyBringChangesIn, undoBringChangesIn } from './bring-changes-in-client'

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

async function runUndo(worktreeId: string, undoId: string, main: string): Promise<void> {
  try {
    const result = await undoBringChangesIn(worktreeId, undoId)
    if (result.status === 'undone') {
      toast.success(
        translate('components.sidebar.bringChangesIn.undone', '{{main}} is back as it was.', {
          main
        })
      )
    } else if (result.status === 'unavailable') {
      toast.error(
        result.reason === 'changed'
          ? translate(
              'components.sidebar.bringChangesIn.undoChanged',
              'Undo is no longer exact: {{main}} changed since. Nothing was undone.',
              { main }
            )
          : translate(
              'components.sidebar.bringChangesIn.undoExpired',
              'Undo is no longer available. Nothing was undone.'
            )
      )
    } else {
      toast.error(result.message)
    }
  } catch (error) {
    toast.error(errorMessage(error))
  }
}

/** The success toast says what arrived and where; Undo appears only when the host can reverse it exactly. */
export function announceApplied(
  worktreeId: string,
  result: Extract<BringChangesInResult, { status: 'applied' }>,
  main: string,
  branch: string | null
): void {
  const description = describeMode(result.mode, main, branch)
  const { undoId } = result
  toast.success(
    translate('components.sidebar.bringChangesIn.applied', 'Changes brought into {{main}}', {
      main
    }),
    {
      description,
      duration: 15_000,
      ...(undoId
        ? {
            action: {
              label: translate('components.sidebar.bringChangesIn.undo', 'Undo'),
              onClick: () => void runUndo(worktreeId, undoId, main)
            }
          }
        : {})
    }
  )
}

function describeMode(mode: BringChangesInMode, main: string, branch: string | null): string {
  if (mode === 'staged') {
    return translate(
      'components.sidebar.bringChangesIn.appliedStaged',
      'They are staged in {{main}}, not committed. This workspace is unchanged.',
      { main }
    )
  }
  return branch
    ? translate(
        'components.sidebar.bringChangesIn.appliedMerged',
        'Merged into {{branch}} in {{main}}. This workspace is unchanged.',
        { branch, main }
      )
    : translate(
        'components.sidebar.bringChangesIn.appliedMergedDetached',
        'Merged into {{main}}. This workspace is unchanged.',
        { main }
      )
}

export function failureText(
  result: Extract<BringChangesInResult, { status: 'failed' }>,
  main: string
): string {
  return result.restored
    ? translate(
        'components.sidebar.bringChangesIn.failedRestored',
        'Bringing changes in failed and {{main}} was put back as it was: {{message}}',
        { main, message: result.message }
      )
    : translate(
        'components.sidebar.bringChangesIn.failedNotRestored',
        'Bringing changes in failed part way. Check Source Control in {{main}}: {{message}}',
        { main, message: result.message }
      )
}

export { errorMessage }

/** Apply, with a lost or refused call as one more outcome instead of a throw. */
export async function requestApply(
  worktreeId: string,
  request: BringChangesInRequest
): Promise<BringChangesInResult | { status: 'unreachable'; message: string }> {
  try {
    return await applyBringChangesIn(worktreeId, request)
  } catch (error) {
    return { status: 'unreachable', message: errorMessage(error) }
  }
}
