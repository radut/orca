import { ORCA_CLOUD_TEAM_POLICY_FLAGS } from '../../shared/orca-profiles/orca-cloud-team-policy'
import { MANAGED_FEATURE_REFUSALS } from '../../shared/orca-profiles/orca-managed-feature-refusals'
import { isTeamFeatureBlocked } from '../orca-profiles/cloud-auth/active-team-capabilities'
import { isManagedFeatureSwitchOn } from '../orca-profiles/managed-policy/managed-policy-state'

/** What paired clients read about who locks this host's artifact publishing switch. */
export function artifactSharingHostBlock(): {
  artifactSharingBlockedByTeam: boolean
  artifactSharingManagedByOrganization?: true
} {
  return {
    artifactSharingBlockedByTeam: isTeamFeatureBlocked(
      ORCA_CLOUD_TEAM_POLICY_FLAGS.artifactSharing
    ),
    ...(isManagedFeatureSwitchOn('disableArtifactPublishing')
      ? { artifactSharingManagedByOrganization: true as const }
      : {})
  }
}

export function assertArtifactSharingSwitchEditable(): void {
  if (isManagedFeatureSwitchOn('disableArtifactPublishing')) {
    throw new Error(MANAGED_FEATURE_REFUSALS.disableArtifactPublishing)
  }
  if (isTeamFeatureBlocked(ORCA_CLOUD_TEAM_POLICY_FLAGS.artifactSharing)) {
    throw new Error('Artifact sharing is turned off by your team.')
  }
}
