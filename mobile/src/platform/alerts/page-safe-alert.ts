import { Alert, Platform } from 'react-native'
import { translate } from '../../i18n/mobile-i18n'

export type PageSafeAlert = {
  title: string
  message?: string
  /** Without it the alert is a notice with one dismiss button. */
  confirm?: { label: string; destructive?: boolean; onPress: () => void }
  cancelLabel?: string
}

let shown: PageSafeAlert | null = null
const listeners = new Set<() => void>()

function publish(next: PageSafeAlert | null): void {
  shown = next
  for (const listener of listeners) {
    listener()
  }
}

/** Alert.alert in the app; on the host-served page, where react-native-web's Alert does nothing,
 *  the page's PageAlertHost shows it as a sheet. */
export function showPageSafeAlert(alert: PageSafeAlert): void {
  if (Platform.OS === 'web') {
    publish(alert)
    return
  }
  const { title, message, confirm, cancelLabel } = alert
  if (!confirm) {
    Alert.alert(title, message)
    return
  }
  Alert.alert(title, message, [
    { text: cancelLabel ?? translate('common.cancel', 'Cancel'), style: 'cancel' },
    {
      text: confirm.label,
      style: confirm.destructive ? 'destructive' : 'default',
      onPress: confirm.onPress
    }
  ])
}

export function dismissPageSafeAlert(): void {
  publish(null)
}

export function subscribePageSafeAlert(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function currentPageSafeAlert(): PageSafeAlert | null {
  return shown
}
