import { useCallback } from 'react'
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native'
import type { MobileNativeChatTailFollow } from './use-mobile-native-chat-tail-follow'

/** The transcript's scroll handler: feeds tail follow, and loads older pages near the top. */
export function useMobileNativeChatScrollLoadEarlier(
  loadEarlierNearTop: (() => void) | undefined,
  tail: Pick<MobileNativeChatTailFollow, 'recordScrollMetrics' | 'scrollMayLoadEarlier'>
): (e: NativeSyntheticEvent<NativeScrollEvent>) => void {
  const { recordScrollMetrics, scrollMayLoadEarlier } = tail
  return useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      recordScrollMetrics(e.nativeEvent)
      if (e.nativeEvent.contentOffset.y < 60 && scrollMayLoadEarlier()) {
        loadEarlierNearTop?.()
      }
    },
    [loadEarlierNearTop, scrollMayLoadEarlier, recordScrollMetrics]
  )
}
