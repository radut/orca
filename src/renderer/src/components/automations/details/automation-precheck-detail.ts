import type { AutomationPrecheck } from '../../../../../shared/automations/automation-definition'
import { formatUiNarrowDuration } from '@/i18n/relative-time-format'
import type { Translate } from '@/i18n/use-translate'

/** The detail page's Precheck row: its timeout when set, with the command on hover. */
export function precheckDetailProperty(
  precheck: AutomationPrecheck | null | undefined,
  t: Translate,
  intlLocale?: string
): { key: string; label: string; value: string; title?: string } {
  return {
    key: 'precheck',
    label: t('auto.components.automations.AutomationDetail.e353ab9516', 'Precheck'),
    value: precheck
      ? t('auto.components.automations.AutomationDetail.precheckEnabled', 'Enabled, {{timeout}}', {
          timeout: formatUiNarrowDuration(precheck.timeoutSeconds, 'second', intlLocale)
        })
      : t('auto.components.automations.AutomationDetail.precheckNone', 'None'),
    title: precheck?.command
  }
}
