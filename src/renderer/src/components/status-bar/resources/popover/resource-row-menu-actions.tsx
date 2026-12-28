import { Moon, X } from 'lucide-react'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store/index'
import type { Worktree } from '../../../../../../shared/worktree/types'
import type { UnifiedSessionRow } from '../workspace-attribution/resource-usage-merge-types'
import { resolveResourceWorkspaceSleep } from '../session-actions/resource-workspace-sleep'
import type { ResourceRowMenuAction } from './resource-row-context-menu'

const ICON_CLS = 'size-3.5'

export function pairedServerKillReason(): string {
  return translate(
    'resourceManager.killPairedUnavailable',
    'This terminal runs on a paired server and can only be ended there.'
  )
}

/** Sleep for the workspaces a row stands for; disabled with the first reason when none can sleep. */
export function resourceSleepAction(
  worktreeIds: readonly (string | null)[],
  onSleep: (worktrees: readonly Worktree[]) => void,
  label = translate('resourceManager.sleepWorkspace', 'Sleep workspace')
): ResourceRowMenuAction {
  const state = useAppStore.getState()
  const sleepable: Worktree[] = []
  let reason: string | null = null
  for (const worktreeId of new Set(worktreeIds)) {
    const result = resolveResourceWorkspaceSleep(state, worktreeId, translate)
    if ('worktree' in result) {
      sleepable.push(result.worktree)
    } else {
      reason ??= result.reason
    }
  }
  return {
    key: 'sleep',
    label,
    icon: <Moon className={ICON_CLS} />,
    disabledReason:
      sleepable.length > 0
        ? null
        : (reason ??
          translate(
            'resourceManager.sleepNoWorkspace',
            'Not a workspace open in this window, so it cannot sleep from here.'
          )),
    onSelect: () => onSleep(sleepable)
  }
}

export function resourceKillAction(
  label: string,
  disabledReason: string | null,
  onSelect: () => void
): ResourceRowMenuAction {
  return {
    key: 'kill',
    label,
    icon: <X className={ICON_CLS} />,
    destructive: true,
    disabledReason,
    onSelect
  }
}

export function resourceKillTerminalAction(
  disabledReason: string | null,
  onSelect: () => void
): ResourceRowMenuAction {
  return resourceKillAction(
    translate('resourceManager.killTerminalItem', 'Kill'),
    disabledReason,
    onSelect
  )
}

/** Kill every terminal this client may end in a workspace or project row. */
export function resourceKillAllAction(
  name: string,
  sessions: readonly UnifiedSessionRow[],
  onKillAll: (label: string, sessions: readonly UnifiedSessionRow[]) => void
): ResourceRowMenuAction {
  const endable = sessions.filter((session) => !session.readOnly)
  const disabledReason =
    sessions.length === 0
      ? translate('resourceManager.killAllNone', 'No terminals are running here.')
      : endable.length === 0
        ? translate(
            'resourceManager.killAllPairedUnavailable',
            'These terminals run on a paired server and can only be ended there.'
          )
        : null
  return resourceKillAction(
    translate('resourceManager.killAllTerminalsItem', 'Kill all terminals'),
    disabledReason,
    () => onKillAll(name, endable)
  )
}
