import type { UiCommandEventApi } from '../../../../../preload/api/window-ui/ui-command-event-api'
import type { MainKeyInputUiApi } from '../../../../../preload/api/window-ui/ui-main-key-input-api'
import { noopUnsubscribe } from '../web-storage'

/** The web client has no main process routing digit jumps or held modifier keys. */
type IndexShortcutUiApi = Pick<UiCommandEventApi, 'onJumpToWorktreeIndex' | 'onJumpToTabIndex'> &
  MainKeyInputUiApi

export const WEB_INDEX_SHORTCUT_API: IndexShortcutUiApi = {
  onJumpToWorktreeIndex: () => noopUnsubscribe,
  onJumpToTabIndex: () => noopUnsubscribe,
  onMainKeyInput: () => noopUnsubscribe
}
