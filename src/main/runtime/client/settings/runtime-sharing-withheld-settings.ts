import type { WithholdableHostOwnedSettingKey } from '../../../../shared/settings/host-owned-settings'

/** Which Orca cloud services this host registered; hosts that predate them register none. */
export type RuntimeSharingServicePresence = {
  artifacts(): boolean
  skills(): boolean
}

/** Sharing switches withheld without their service: clients treat absence as "ask the host", which
 *  names the real cause. */
export function withheldSharingSettings(
  services: RuntimeSharingServicePresence | undefined
): WithholdableHostOwnedSettingKey[] {
  return [
    ...(services?.artifacts() === false ? (['artifactSharingEnabled'] as const) : []),
    ...(services?.skills() === false ? (['agentSkillSharingEnabled'] as const) : [])
  ]
}
