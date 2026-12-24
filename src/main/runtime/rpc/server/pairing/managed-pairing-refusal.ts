import { MANAGED_FEATURE_REFUSALS } from '../../../../../shared/orca-profiles/orca-managed-feature-refusals'
import { isManagedFeatureSwitchOn } from '../../../../orca-profiles/managed-policy/managed-policy-state'
import { pairingUnavailable, type PairingOfferUnavailable } from '../runtime-rpc-pairing-types'

/** Refuses a new pairing offer this device's managed policy turns off; null allows it. */
export function managedPairingRefusal(usesRelay: boolean): PairingOfferUnavailable | null {
  if (isManagedFeatureSwitchOn('disableRemotePairing')) {
    return pairingUnavailable('disabled_by_policy', MANAGED_FEATURE_REFUSALS.disableRemotePairing)
  }
  if (usesRelay && isManagedFeatureSwitchOn('disableRelay')) {
    return pairingUnavailable('disabled_by_policy', MANAGED_FEATURE_REFUSALS.disableRelay)
  }
  return null
}
