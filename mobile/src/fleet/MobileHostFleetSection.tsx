import { Pressable } from 'react-native'
import { Plus } from 'lucide-react-native'
import { ListGroup, ListRow, SectionHeader } from '../components/list/ListGroup'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { useMobileColors } from '../theme/use-mobile-color-scheme'
import { useHostClient } from '../transport/connection/host-client-hooks'
import { useOptionalRouteCapability } from '../worktree/execution-hosts/use-route-capability'
import type { FleetHost } from '../../../src/shared/orchestration/fleet-dashboard/fleet-dashboard-contract'
import { FLEET_DASHBOARD_RUNTIME_CAPABILITY } from '../../../src/shared/orchestration/fleet-dashboard/fleet-dashboard-contract'
import { fleetHostStateLabel } from '../../../src/shared/orchestration/fleet-dashboard/fleet-dashboard-text'
import { WORKER_JOIN_CAPABILITY } from '../../../src/shared/orchestration/worker-join/worker-join-contract'
import { useMobileFleet } from './use-mobile-fleet'

const PREVIEW_ROWS = 3

/** The coordinator's Fleet beside its Bots on the host screen: a summary, a few workers, "+" and See all.
 *  Shown only while the host advertises its fleet. */
export function MobileHostFleetSection({
  hostId,
  navigate
}: {
  hostId: string
  navigate: (path: string) => void
}) {
  const capable = useOptionalRouteCapability(FLEET_DASHBOARD_RUNTIME_CAPABILITY)
  return capable ? <FleetSection hostId={hostId} navigate={navigate} /> : null
}

function FleetSection({ hostId, navigate }: { hostId: string; navigate: (path: string) => void }) {
  const t = useMobileTranslation()
  const colors = useMobileColors()
  const { client, state } = useHostClient(hostId)
  const fleet = useMobileFleet(client, state === 'connected')
  const joinable = useOptionalRouteCapability(WORKER_JOIN_CAPABILITY)
  const fleetPath = `/h/${encodeURIComponent(hostId)}/fleet`
  const hosts = (fleet.snapshot?.hosts.items ?? []).filter((h) => h.environmentId !== 'local')
  const live = hosts.filter((h) => h.leaseState === 'live').length
  const away = hosts.length - live
  const pools = fleet.snapshot?.pools.items.length ?? 0
  return (
    <>
      <SectionHeader
        title={t('fleet.page.title', 'Fleet')}
        trailing={
          joinable ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('fleet.join.generate', 'Generate worker join link…')}
              hitSlop={8}
              onPress={() => navigate(`${fleetPath}?join=link`)}
            >
              <Plus size={18} color={colors.textSecondary} />
            </Pressable>
          ) : undefined
        }
      />
      <ListGroup>
        <ListRow
          title={
            fleet.snapshot
              ? t('fleet.mobile.summary', '{{live}} live · {{away}} away · {{pools}} pools', {
                  live,
                  away,
                  pools
                })
              : t('fleet.page.loading', 'Reading the fleet…')
          }
        />
        {hosts.slice(0, PREVIEW_ROWS).map((host) => (
          <ListRow
            key={host.environmentId}
            title={host.name}
            value={fleetHostStateLabel(t, host)}
            valueColor={stateColor(colors, host)}
            onPress={() => navigate(fleetPath)}
          />
        ))}
        <ListRow
          title={t('fleet.mobile.seeAll', 'See all')}
          navigates
          onPress={() => navigate(fleetPath)}
        />
      </ListGroup>
    </>
  )
}

function stateColor(colors: ReturnType<typeof useMobileColors>, host: FleetHost): string {
  switch (host.leaseState) {
    case 'live':
      return colors.statusGreen
    case 'suspect':
      return colors.statusAmber
    case 'lost':
      return colors.statusRed
    default:
      return colors.textSecondary
  }
}
