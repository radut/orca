import { useSyncExternalStore } from 'react'
import { ConfirmModal } from '../../components/sheets/ConfirmModal'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import {
  currentPageSafeAlert,
  dismissPageSafeAlert,
  subscribePageSafeAlert
} from './page-safe-alert'

/** Shows the page's alerts (see showPageSafeAlert); mounted once at the page root. */
export function PageAlertHost() {
  const t = useMobileTranslation()
  const alert = useSyncExternalStore(
    subscribePageSafeAlert,
    currentPageSafeAlert,
    currentPageSafeAlert
  )
  const confirm = alert?.confirm
  return (
    <ConfirmModal
      visible={alert !== null}
      title={alert?.title ?? ''}
      message={alert?.message}
      confirmLabel={confirm ? confirm.label : t('common.ok', 'OK')}
      cancelLabel={confirm ? alert?.cancelLabel : null}
      destructive={confirm?.destructive}
      onConfirm={confirm?.onPress}
      onCancel={dismissPageSafeAlert}
    />
  )
}
