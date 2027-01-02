import { normalizeFeatureInteractions } from '../../../../../shared/feature-education/interactions/feature-interactions'
import type { FeatureInteractionId } from '../../../../../shared/feature-education/interactions/feature-interaction-catalog'
import type { HostUiReply } from '#shared/rpc-contract/client-ui/client-ui-rpc-results'
import { callRuntimeResult } from '../../runtime/client/web-runtime-calls'
import { UI_STORAGE_KEY, writeJson } from '../web-storage'
import { mergeWebUIState, readLocalWebUIState } from './web-ui-state'

/** Counts the interaction locally first, then keeps the host's merged state when it answers. */
export async function recordWebFeatureInteraction<T>(
  id: FeatureInteractionId,
  persistHostState: (hostUI: HostUiReply['ui']) => T
) {
  const current = readLocalWebUIState()
  const featureInteractions = normalizeFeatureInteractions(current.featureInteractions)
  const existing = featureInteractions[id]
  const optimistic = mergeWebUIState(current, {
    featureInteractions: {
      ...featureInteractions,
      [id]: {
        firstInteractedAt: existing?.firstInteractedAt ?? Date.now(),
        interactionCount: (existing?.interactionCount ?? 0) + 1
      }
    }
  })
  writeJson(UI_STORAGE_KEY, optimistic)
  try {
    const result = await callRuntimeResult('ui.recordFeatureInteraction', id, 15_000)
    return persistHostState(result.ui)
  } catch {
    return optimistic
  }
}
