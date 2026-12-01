// The owner hears it when this coordinator gets fenced: a banner here and a phone push, in this host's UI language
// (a headless host sends the English).
import { englishTranslate } from '../../../../../shared/i18n/english-translate'
import { getRuntimeDesktopSurface } from '../../../construction/runtime-desktop-surface'
import type { OwnerNotice } from '../../../push/notifications/runtime-mobile-notification-controller'
import { onCoordinatorTermFenced } from './coordinator-term-fence'

export const COORDINATOR_TERM_NOTICE_COPY = {
  fencedTitle: 'This Orca coordinator is fenced',
  fencedBody:
    'Most hosts follow coordinator term {{term}}, so this coordinator stopped sending work. Stop this copy, or set ORCA_COORDINATOR_EPOCH above {{term}} if it is the one meant to lead.'
} as const

function noticeText(
  code: keyof typeof COORDINATOR_TERM_NOTICE_COPY,
  values: Record<string, string | number>
): string {
  const english = COORDINATOR_TERM_NOTICE_COPY[code]
  const translate = getRuntimeDesktopSurface().translateNotification
  return translate
    ? translate(`coordinatorTerm.notices.${code}`, english, values)
    : englishTranslate(code, english, values)
}

/** Tells the owner when a fixed-term coordinator is fenced by its hosts' majority. */
export function subscribeCoordinatorTermOwnerNotice(
  notify: (notice: OwnerNotice) => void
): () => void {
  return onCoordinatorTermFenced((state) => {
    if (!state) {
      return
    }
    notify({
      id: `coordinator-term-fenced:${state.higherTerm}`,
      title: noticeText('fencedTitle', {}),
      body: noticeText('fencedBody', { term: state.higherTerm })
    })
  })
}
