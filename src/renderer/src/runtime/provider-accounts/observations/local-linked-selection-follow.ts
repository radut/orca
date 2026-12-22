// A converted agent's account switch moves its login link, not the saved selection, so the local
// one-shot account read would miss a switch made elsewhere (the phone, automatic switching). Follow
// this host's own account stream and hand on the lists whenever their selection changes.
import type {
  ClaudeRateLimitAccountsState,
  CodexRateLimitAccountsState
} from '../../../../../shared/agent-accounts/managed-account-types'
import { subscribeRuntimeRpc } from '../../rpc/subscriptions/runtime-rpc-subscribe'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { refreshAgentLoginSlots } from '@/components/settings/accounts/login-slots/agent-login-slots-client'

type Lists = {
  claude: ClaudeRateLimitAccountsState
  codex: CodexRateLimitAccountsState
  loginSlotRevision?: number
}

function isLists(value: unknown): value is Lists {
  return (
    typeof value === 'object' &&
    value !== null &&
    'claude' in value &&
    'codex' in value &&
    typeof value.claude === 'object' &&
    typeof value.codex === 'object'
  )
}

const selectionKey = (lists: Lists): string =>
  JSON.stringify([
    lists.claude.activeAccountId,
    lists.claude.systemDefaultLinked,
    lists.codex.activeAccountId,
    lists.codex.systemDefaultLinked,
    lists.loginSlotRevision ?? 0
  ])

export function followLocalLinkedSelection(
  baseline: Lists,
  onChange: (lists: Lists) => void
): () => void {
  let closed = false
  let last = selectionKey(baseline)
  let stop: (() => void) | null = null
  void subscribeRuntimeRpc({ kind: 'local' }, 'accounts.subscribe', null, {
    onEvent: (frame) => {
      const snapshot =
        typeof frame === 'object' && frame !== null && 'snapshot' in frame ? frame.snapshot : null
      if (closed || !isLists(snapshot)) {
        return
      }
      const key = selectionKey(snapshot)
      if (key !== last) {
        last = key
        void refreshAgentLoginSlots({ kind: 'local' })
        onChange(snapshot)
      }
    },
    onError: () => {},
    onClose: () => {}
  }).then(
    (handle) => {
      stop = handle.unsubscribe
      if (closed) {
        stop()
      }
    },
    () => {}
  )
  return () => {
    closed = true
    stop?.()
  }
}

/** Refreshes a host's login slots whenever its account stream reports a new slot revision. */
export function slotRevisionWatcher(target: RuntimeClientTarget): (revision?: number) => void {
  let seen: number | undefined
  return (revision) => {
    if (revision !== seen) {
      seen = revision
      void refreshAgentLoginSlots(target)
    }
  }
}
