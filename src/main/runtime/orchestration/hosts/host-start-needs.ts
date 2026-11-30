import type { WorkWeight } from '../../../../shared/orchestration/hosts/host-registry-contract'
import {
  WORK_PROFILES,
  workNeeds,
  type WorkNeeds
} from '../../../../shared/orchestration/hosts/host-resources-contract'

function positiveInt(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : undefined
}

/**
 * A start's weight and needs from its params: --weight (heavy unless light), --profile, and
 * --ram-mib / --disk-mib overrides. The params schema already checked their ranges.
 */
export function startNeeds(values: Record<string, unknown>): {
  weight: WorkWeight
  needs: WorkNeeds
} {
  const weight: WorkWeight = values.weight === 'light' ? 'light' : 'heavy'
  const profile = WORK_PROFILES.find((p) => p === values.profile)
  return {
    weight,
    needs: workNeeds({
      weight,
      profile,
      ramMib: positiveInt(values.ramMib),
      diskMib: positiveInt(values.diskMib)
    })
  }
}
