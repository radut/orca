import type { Translate } from '@/i18n/use-translate'
import type {
  HostTrustTier,
  WorkWeight
} from '../../../../../shared/orchestration/hosts/host-registry-contract'

export function trustTierLabel(t: Translate, tier: HostTrustTier): string {
  switch (tier) {
    case 'owner':
      return t('fleet.join.trust.owner', 'Owner (full access)')
    case 'restricted':
      return t('fleet.join.trust.restricted', 'Restricted')
    case 'none':
      return t('fleet.join.trust.none', 'None (no work until raised)')
  }
}

export function workWeightLabel(t: Translate, weight: WorkWeight): string {
  return weight === 'light'
    ? t('fleet.join.weight.light', 'Light work')
    : t('fleet.join.weight.heavy', 'Heavy work')
}

/** Copies text the user asked for; a refusal of the clipboard shows as a toast by the caller. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await window.api.ui.writeClipboardText(text)
    return true
  } catch {
    return false
  }
}
