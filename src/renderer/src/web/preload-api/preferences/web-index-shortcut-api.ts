import type { PreloadApi } from '../../../../../preload/api-types'
import { noopUnsubscribe } from '../web-storage'

/** The web client has no main process routing digit jumps or held modifier keys. */
export const WEB_INDEX_SHORTCUT_API: Pick<
  PreloadApi['ui'],
  'onJumpToWorktreeIndex' | 'onJumpToTabIndex' | 'onMainKeyInput'
> = {
  onJumpToWorktreeIndex: () => noopUnsubscribe,
  onJumpToTabIndex: () => noopUnsubscribe,
  onMainKeyInput: () => noopUnsubscribe
}
