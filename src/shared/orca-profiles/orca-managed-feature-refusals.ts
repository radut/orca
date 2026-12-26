import type { OrcaManagedFeatureSwitch } from './orca-managed-policy'

// English refusals for main, orcad and CLI callers; the renderer shows its own translated copy.
export const MANAGED_FEATURE_REFUSALS: Record<OrcaManagedFeatureSwitch, string> = {
  disableRemotePairing:
    'Pairing is turned off on this device by your organization (managed policy disableRemotePairing).',
  disableRelay:
    'Orca Relay is turned off on this device by your organization (managed policy disableRelay).',
  disableArtifactPublishing:
    'Publishing artifacts is turned off on this device by your organization (managed policy disableArtifactPublishing).'
}
