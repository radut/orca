import { ChevronRight } from 'lucide-react'
import { useContext, useState } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import { NATIVE_CHAT_TURN_DIFF_SETTING_SECTION_ID } from '../../../settings/chat/native-chat-turn-diff-setting-target'
import { DiffLineCounts } from '../../../right-sidebar/source-control/listing/diff-line-counts'
import { NativeChatDiffCard } from './NativeChatDiffCard'
import { warmNativeChatDiffCard } from './native-chat-diff-card-body-preload'
import { NativeChatFileCard } from '../../files/NativeChatFileCard'
import { useNativeChatChangedFileOpen } from '../../files/use-native-chat-changed-file-open'
import { useNativeChatFileOpen } from '../../links/actions/native-chat-link-click-context'
import { getRelativePathInsideRoot } from '@/lib/path'
import { NativeChatExpandable } from '../../messages/disclosure/NativeChatExpandable'
import {
  NativeChatCardHideButton,
  NATIVE_CHAT_HIDEABLE_CARD_CLASS
} from '../../messages/disclosure/NativeChatCardHideButton'
import { useNativeChatDisclosure } from '../../messages/disclosure/native-chat-disclosure-store'
import {
  NATIVE_CHAT_TIMELINE_ICON_ONLY_CLASS,
  nativeChatTimelineChevronStateClass
} from '../../messages/events/native-chat-timeline-row'
import { nativeChatEditFileBaseName } from '../../../../../../shared/native-chat/tools/native-chat-edit-model'
import { NATIVE_CHAT_TURN_DIFF_SHOWN_FILES } from '../../viewport/virtualization/native-chat-row-height-estimate'
import {
  nativeChatTurnDiffEditFile,
  type NativeChatTurnDiff,
  type NativeChatTurnDiffFile
} from '../../../../../../shared/native-chat/tools/native-chat-turn-diffs'
import { visibleWithOverflow } from '../../../../../../shared/list-overflow'
import { AGENT_SESSION_TURN_UNDO_MAX_FILES } from '../../../../../../shared/agent-session/lifecycle/turn-undo/agent-session-turn-undo'
import { NativeChatTurnUndoContext } from './turn-undo/native-chat-turn-undo-context'
import { NativeChatTurnUndoButton } from './turn-undo/NativeChatTurnUndoButton'
import {
  NativeChatTurnUndoDialog,
  type NativeChatTurnUndoRequest
} from './turn-undo/NativeChatTurnUndoDialog'

const undoFileOf = (file: NativeChatTurnDiffFile) => ({
  path: file.path,
  ...(file.oldPath ? { oldPath: file.oldPath } : {}),
  ...(file.created ? { created: true as const } : {}),
  ...(file.deleted ? { deleted: true as const } : {})
})

function TurnDiffFilePatches({ file }: { file: NativeChatTurnDiffFile }): React.JSX.Element {
  return (
    <div className="pl-1.5">
      {file.edits.map((edit) => {
        const patch = nativeChatTurnDiffEditFile(edit)
        return patch ? (
          <NativeChatDiffCard
            key={`${edit.target.messageId}:${edit.target.editKey}:${edit.fileIndex}`}
            file={patch}
            initialOpen
            disclosureKey={`turn-diff-card:${edit.target.messageId}:${edit.target.editKey}:${edit.fileIndex}`}
          />
        ) : null
      })}
    </div>
  )
}

function TurnDiffFileRow({
  file,
  hideButton,
  onUndo
}: {
  file: NativeChatTurnDiffFile
  hideButton?: React.ReactNode
  onUndo?: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const name = nativeChatEditFileBaseName(file.path)
  const disclosureKey = `turn-diff:${file.edits[0]?.target.messageId}:${file.path}`
  const { open, setOpen } = useNativeChatDisclosure(disclosureKey, false)
  // Deleted by this turn: nothing to open, though the chevron still shows what it removed.
  const openAction = useNativeChatChangedFileOpen(file.path, !file.deleted)
  const worktreePath = useNativeChatFileOpen()?.worktreePath ?? null
  // Agents often name files absolutely; the chat's own directory is noise in a narrow row.
  const shownPath = getRelativePathInsideRoot(file.path, worktreePath) ?? file.path
  return (
    <div>
      <div className="group/timeline-row flex min-w-0 items-center gap-0.5">
        <NativeChatFileCard
          variant="row"
          path={file.path}
          name={name}
          detail={shownPath.slice(0, -name.length)}
          meta={
            <>
              {file.deleted ? (
                <span>{t('components.native-chat.turnDiff.deleted', 'Deleted')}</span>
              ) : null}
              <DiffLineCounts added={file.added} removed={file.removed} />
            </>
          }
          action={openAction}
        />
        {hideButton}
        {onUndo ? (
          <NativeChatTurnUndoButton
            label={t('components.native-chat.turnUndo.undoFile', 'Undo changes to this file')}
            onClick={onUndo}
          />
        ) : null}
        <Button
          variant="ghost"
          size="icon-xs"
          className="shrink-0"
          aria-expanded={open}
          aria-label={t('components.native-chat.turnDiff.showDiff', 'Show diff: {{path}}', {
            path: file.path
          })}
          onClick={() => setOpen(!open)}
          // Its patches open with the row, before a card of theirs could load the grammar.
          onPointerEnter={() => warmNativeChatDiffCard(file.path)}
          onFocus={() => warmNativeChatDiffCard(file.path)}
        >
          <ChevronRight
            aria-hidden
            className={cn(
              'size-3.5',
              nativeChatTimelineChevronStateClass(open),
              NATIVE_CHAT_TIMELINE_ICON_ONLY_CLASS
            )}
          />
        </Button>
      </div>
      <NativeChatExpandable open={open}>
        <TurnDiffFilePatches file={file} />
      </NativeChatExpandable>
    </div>
  )
}

export function NativeChatTurnDiffRollup({
  diff,
  turnKey
}: {
  diff: NativeChatTurnDiff
  /** The turn's opening item, which names its checkpoints. */
  turnKey?: string
}): React.JSX.Element {
  const t = useTranslate()
  const undoSurface = useContext(NativeChatTurnUndoContext)
  const [undoRequest, setUndoRequest] = useState<NativeChatTurnUndoRequest | null>(null)
  const worktreePath = useNativeChatFileOpen()?.worktreePath ?? null
  // A partial diff would undo only what loaded; a working chat's files are still moving.
  const undo =
    undoSurface && !undoSurface.working && turnKey && !diff.truncated
      ? (files: readonly NativeChatTurnDiffFile[]) =>
          setUndoRequest({
            itemId: turnKey,
            files: files.map(undoFileOf),
            single: files.length === 1
          })
      : undefined
  const { open: showAll, setOpen: setShowAll } = useNativeChatDisclosure(
    `turn-diff-files:${diff.files[0]?.edits[0]?.target.messageId}`,
    false
  )
  const { visible: files, hiddenCount: remaining } = visibleWithOverflow(
    diff.files,
    showAll ? diff.files.length : NATIVE_CHAT_TURN_DIFF_SHOWN_FILES
  )
  const hideButton = (
    <NativeChatCardHideButton
      updates={{ nativeChatTurnDiffSummary: false }}
      settingSectionId={NATIVE_CHAT_TURN_DIFF_SETTING_SECTION_ID}
      hiddenMessage={t(
        'components.native-chat.turnDiff.hidden',
        "Orca won't show turn diffs anymore"
      )}
    />
  )
  // One whole file is its own summary: the row alone, one line tall, carries the Hide button.
  const single = diff.files.length === 1 && !diff.truncated
  return (
    <div
      className={`${NATIVE_CHAT_HIDEABLE_CARD_CLASS} rounded-lg border border-chat-code-border text-xs text-chat-foreground-faint ${single ? 'p-1' : 'p-2'}`}
    >
      {single ? null : (
        <div className="flex min-w-0 items-center gap-1.5 px-1.5 pb-1">
          <span className="flex min-w-0 items-baseline gap-1.5 overflow-x-clip">
            <span className="min-w-0 truncate">
              {t('components.native-chat.turnDiff.changedFiles', '{{count}} changed files', {
                count: diff.files.length,
                defaultValue_one: '{{count}} changed file'
              })}
            </span>
            <DiffLineCounts added={diff.added} removed={diff.removed} />
            {diff.truncated ? (
              <span>{t('components.native-chat.turnDiff.partial', 'Partial diff')}</span>
            ) : null}
          </span>
          {hideButton}
          {undo && diff.files.length <= AGENT_SESSION_TURN_UNDO_MAX_FILES ? (
            <NativeChatTurnUndoButton
              label={t('components.native-chat.turnUndo.undoTurn', "Undo this turn's changes")}
              onClick={() => undo(diff.files)}
            />
          ) : null}
        </div>
      )}
      <div className="space-y-0.5">
        {files.map((file) => (
          <TurnDiffFileRow
            key={file.path}
            file={file}
            hideButton={single ? hideButton : undefined}
            {...(undo ? { onUndo: () => undo([file]) } : {})}
          />
        ))}
        {remaining > 0 ? (
          <Button variant="ghost" size="xs" onClick={() => setShowAll(true)}>
            {t('components.native-chat.turnDiff.showMoreFiles', 'Show {{count}} more', {
              count: remaining
            })}
          </Button>
        ) : null}
      </div>
      {undoRequest && undoSurface ? (
        <NativeChatTurnUndoDialog
          surface={undoSurface}
          request={undoRequest}
          shownPath={(path) => getRelativePathInsideRoot(path, worktreePath) ?? path}
          onClose={() => setUndoRequest(null)}
        />
      ) : null}
    </div>
  )
}
