import { useMemo } from 'react'
import { useHostUpdateToast } from '../../../../host-update-notice/HostUpdateNotice'
import { useMobileUiLocale } from '../../../../i18n/use-mobile-translation'

/** What the queued cards' captions read beyond the queue: the host update line and the UI language. */
export function useMobileQueuedCardContext() {
  const hostUpdate = useHostUpdateToast().message
  const uiLocale = useMobileUiLocale()
  return useMemo(() => ({ hostUpdate, uiLocale }), [hostUpdate, uiLocale])
}
