import { addEnvironmentFromPairingCode as addFromPairingCode } from '../../../../shared/remote-runtime/host-store/runtime-environment-store'
import { isManagedFeatureSwitchOn } from '../../../orca-profiles/managed-policy/managed-policy-state'
import { MANAGED_FEATURE_REFUSALS } from '../../../../shared/orca-profiles/orca-managed-feature-refusals'

/** A pasted code adds its server only while this device's managed policy allows pairing. */
export async function addEnvironmentFromPairingCode(
  ...args: Parameters<typeof addFromPairingCode>
): ReturnType<typeof addFromPairingCode> {
  if (isManagedFeatureSwitchOn('disableRemotePairing')) {
    throw new Error(MANAGED_FEATURE_REFUSALS.disableRemotePairing)
  }
  return addFromPairingCode(...args)
}
