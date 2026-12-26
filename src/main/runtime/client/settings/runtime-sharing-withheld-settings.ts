import type { WithholdableHostOwnedSettingKey } from '../../../../shared/settings/host-owned-settings'
import type { RuntimeSharingServicePresence } from './runtime-client-settings-shape'

export type { RuntimeSharingServicePresence }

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
