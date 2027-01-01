import { useCallback, useSyncExternalStore } from 'react'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { ProviderAccountsSnapshot } from './runtime-provider-accounts-client'
import { readOwnerAccounts, subscribeOwnerAccounts } from './owner-accounts-stream'

/** A server's live account lists from its shared stream; null for this device or until it answers. */
export function useHostAccountsSnapshot(
  target: RuntimeClientTarget,
  enabled = true
): ProviderAccountsSnapshot | null {
  const environmentId = enabled && target.kind === 'environment' ? target.environmentId : null
  const subscribe = useCallback(
    (listener: () => void) =>
      environmentId ? subscribeOwnerAccounts(environmentId, listener) : () => undefined,
    [environmentId]
  )
  const read = useCallback(
    () => (environmentId ? (readOwnerAccounts(environmentId)?.snapshot ?? null) : null),
    [environmentId]
  )
  return useSyncExternalStore(subscribe, read, read)
}
