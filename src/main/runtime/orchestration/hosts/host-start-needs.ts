import type { WorkWeight } from '../../../../shared/orchestration/hosts/host-registry-contract'
import {
  WORK_PROFILES,
  workNeeds,
  type WorkNeeds
} from '../../../../shared/orchestration/hosts/host-resources-contract'
import { parseHostCapabilities } from '../../../../shared/orchestration/hosts/host-fleet-role-contract'

function positiveInt(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : undefined
}

/**
 * A start's weight and needs from its params: --weight (heavy unless light), --profile (agent when
 * neither is given, else by weight), --ram / --disk overrides and --needs capabilities. The params schema already checked their ranges.
 */
export function startNeeds(values: Record<string, unknown>): {
  weight: WorkWeight
  needs: WorkNeeds
} {
  const weight: WorkWeight = values.weight === 'light' ? 'light' : 'heavy'
  // A worker named no weight or profile is an agent run: its own estimate, not a build's.
  const profile =
    WORK_PROFILES.find((p) => p === values.profile) ??
    (values.weight === undefined ? 'agent' : undefined)
  return {
    weight,
    needs: workNeeds({
      weight,
      profile,
      ramMib: positiveInt(values.ramMib),
      diskMib: positiveInt(values.diskMib),
      capabilities: parseHostCapabilities(values.needs)
    })
  }
}
