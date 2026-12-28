import { useAppStoreKey } from '@/store/use-app-store-keys'
import {
  isOrcaCloudTeamFeatureBlocked,
  type OrcaCloudTeamFeatureFlag
} from '../../../shared/orca-profiles/orca-cloud-team-policy'
import type { OrcaManagedFeatureSwitch } from '../../../shared/orca-profiles/orca-managed-policy'

export function useOrcaTeamFeatureBlocked(flag: OrcaCloudTeamFeatureFlag): boolean {
  return useAppStoreKey('orcaProfileAuthStatus', (orcaProfileAuthStatus) =>
    isOrcaCloudTeamFeatureBlocked(orcaProfileAuthStatus, flag)
  )
}

/** True when this device's managed policy (MDM, Group Policy or /etc) turns the feature off. */
export function useManagedFeatureSwitch(name: OrcaManagedFeatureSwitch): boolean {
  return useAppStoreKey(
    'orcaProfileAuthStatus',
    (orcaProfileAuthStatus) => orcaProfileAuthStatus?.managedSwitches?.[name] === true
  )
}
