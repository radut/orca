import { translate } from '@/i18n/i18n'
import type {
  AgentSessionTurnUndoFileVerdict,
  AgentSessionTurnUndoMode,
  AgentSessionTurnUndoSkipReason,
  AgentSessionTurnUndoUnavailableReason
} from '../../../../../../../shared/agent-session/lifecycle/turn-undo/agent-session-turn-undo'

const K = 'components.native-chat.turnUndo'

export function sayTurnUndoSkip(reason: AgentSessionTurnUndoSkipReason): string {
  switch (reason) {
    case 'changed-since':
      return translate(`${K}.skip.changedSince`, 'Changed again since, in the same place')
    case 'exists-again':
      return translate(`${K}.skip.existsAgain`, 'A file is there again')
    case 'binary':
      return translate(`${K}.skip.binary`, "Binary file: can't be undone here")
    case 'too-large':
      return translate(`${K}.skip.tooLarge`, 'Too large to undo here')
    case 'not-a-file':
      return translate(`${K}.skip.notAFile`, 'Not a plain file (link or folder)')
    case 'outside-workspace':
      return translate(`${K}.skip.outside`, 'Outside this workspace')
    case 'not-recorded':
      return translate(`${K}.skip.notRecorded`, 'Not captured on disk (ignored by Git?)')
    case 'already-undone':
      return translate(`${K}.skip.alreadyUndone`, 'Already as it was')
    case 'converted':
      return translate(`${K}.skip.converted`, 'Git converts this file (filter or encoding)')
    case 'maybe-existed':
      return translate(
        `${K}.skip.maybeExisted`,
        "Kept: can't prove this turn created it (Git may have ignored it before)"
      )
    case 'case-only-rename':
      return translate(`${K}.skip.caseRename`, 'Renamed only by letter case')
    case 'write-failed':
      return translate(`${K}.skip.writeFailed`, "Couldn't write this file")
  }
}

export function sayTurnUndoUnavailable(reason: AgentSessionTurnUndoUnavailableReason): string {
  switch (reason) {
    case 'no-checkpoint':
      return translate(
        `${K}.unavailable.noCheckpoint`,
        "Orca didn't record this turn's files, so it can't undo them. Turns are recorded in Git workspaces when nothing else works there at the same time."
      )
    case 'workspace-busy':
      return translate(
        `${K}.unavailable.busy`,
        'An agent is working in this workspace. Try again when it is idle.'
      )
    case 'unsupported-agent':
      return translate(`${K}.unavailable.agent`, "This agent's edits can't be undone here.")
    case 'unsupported-location':
      return translate(`${K}.unavailable.location`, "Files in WSL can't be undone here yet.")
    case 'git-index-locked':
      return translate(`${K}.unavailable.gitBusy`, 'Git is busy in this workspace. Try again.')
    case 'failed':
      return translate(`${K}.unavailable.failed`, "Couldn't undo these changes.")
  }
}

export function sayTurnUndoAction(file: AgentSessionTurnUndoFileVerdict): string {
  if ('skipped' in file) {
    return sayTurnUndoSkip(file.skipped)
  }
  switch (file.action) {
    case 'restore':
      return translate(`${K}.action.restore`, 'Put back')
    case 'remove':
      return translate(`${K}.action.remove`, 'Remove (the turn created it)')
    case 'merge':
      return translate(`${K}.action.merge`, "Put back the turn's lines, keep later edits")
  }
}

export function sayTurnUndoDone(
  mode: AgentSessionTurnUndoMode,
  changed: number,
  skipped: number
): string {
  const done =
    mode === 'undo'
      ? translate(`${K}.done.undo`, 'Undid changes to {{count}} files', {
          count: changed,
          defaultValue_one: 'Undid changes to {{count}} file'
        })
      : translate(`${K}.done.redo`, 'Redid changes to {{count}} files', {
          count: changed,
          defaultValue_one: 'Redid changes to {{count}} file'
        })
  return skipped === 0
    ? done
    : `${done}. ${translate(`${K}.done.skipped`, '{{count}} left alone', { count: skipped })}`
}
