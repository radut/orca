import { defineFixture } from '../../../../../component-fixtures/component-fixture'
import { NativeChatTurnUndoDialog } from './NativeChatTurnUndoDialog'
import {
  NativeChatTurnUndoContext,
  type NativeChatTurnUndoSurface
} from './native-chat-turn-undo-context'
import { NativeChatTurnDiffRollup } from '../NativeChatTurnDiffRollup'
import type { AgentSessionTurnUndoResult } from '../../../../../../../shared/agent-session/lifecycle/turn-undo/agent-session-turn-undo'
import type { NativeChatTurnDiffFile } from '../../../../../../../shared/native-chat/tools/native-chat-turn-diffs'

const surface: NativeChatTurnUndoSurface = {
  target: { kind: 'local' },
  sessionId: 'fixture-chat',
  working: false
}

const preview: AgentSessionTurnUndoResult = {
  ok: true,
  applied: false,
  redoable: false,
  files: [
    { path: 'src/greeting.ts', action: 'restore', added: 1, removed: 1 },
    { path: 'src/status.ts', action: 'merge', added: 2, removed: 3 },
    { path: 'src/new-helper.ts', action: 'remove', added: 0, removed: 14 },
    { path: 'src/legacy/old-tabs.ts', action: 'restore', added: 58, removed: 0 },
    { path: 'src/config.ts', skipped: 'changed-since' },
    { path: 'assets/logo.png', skipped: 'binary' }
  ]
}

const answer = (result: AgentSessionTurnUndoResult) => () =>
  Reflect.set(window.api, 'runtime', {
    ...window.api.runtime,
    call: () => Promise.resolve({ ok: true, result })
  })

const request = {
  itemId: 'turn',
  single: false,
  files: preview.files.map(({ path }) => ({ path }))
}

export const withPreview = defineFixture({
  width: 560,
  setup: answer(preview),
  render: () => (
    <NativeChatTurnUndoDialog
      surface={surface}
      request={request}
      shownPath={(path) => path}
      onClose={() => {}}
    />
  )
})

export const unavailable = defineFixture({
  width: 560,
  setup: answer({ ok: false, reason: 'no-checkpoint' }),
  render: () => (
    <NativeChatTurnUndoDialog
      surface={surface}
      request={{ ...request, single: true, files: [{ path: 'src/greeting.ts' }] }}
      shownPath={(path) => path}
      onClose={() => {}}
    />
  )
})

const file = (path: string, added: number, removed: number): NativeChatTurnDiffFile => ({
  path,
  added,
  removed,
  truncated: false,
  deleted: false,
  target: { messageId: 'edits', editKey: path, fileIndex: 0 },
  edits: []
})
const files = [file('src/greeting.ts', 1, 1), file('src/status.ts', 3, 2)]

export const rollupActions = defineFixture({
  width: 560,
  render: () => (
    <NativeChatTurnUndoContext value={surface}>
      <NativeChatTurnDiffRollup
        turnKey="turn"
        diff={{ files, added: 4, removed: 3, truncated: false }}
      />
    </NativeChatTurnUndoContext>
  ),
  // Keyboard focus reveals the row actions, as card hover does.
  interact: (frame) => {
    frame.ownerDocument.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    frame
      .querySelector<HTMLButtonElement>('button[aria-label="Undo this turn\'s changes"]')
      ?.focus()
  }
})
