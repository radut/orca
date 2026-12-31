import { View } from 'react-native'
import { ListGroup, ListRow, SectionHeader } from '../components/list/ListGroup'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { useMobileColors } from '../theme/use-mobile-color-scheme'
import { fleetAge } from '../../../src/shared/orchestration/fleet-dashboard/fleet-dashboard-text'
import { joinLinkIsActive } from '../../../src/shared/orchestration/fleet-dashboard/worker-join-display'
import type { MobileWorkerJoin } from './use-mobile-worker-join'
import type { WorkerJoinSheets } from './worker-join-sheet-state'

/** Joined workers above the hosts: Generate worker join link, the links, and each worker's actions. */
export function MobileJoinedWorkers({
  join,
  sheets,
  nowMs
}: {
  join: MobileWorkerJoin
  sheets: WorkerJoinSheets
  nowMs: number
}) {
  const t = useMobileTranslation()
  const colors = useMobileColors()
  const workers = (join.workers ?? []).filter((worker) => worker.state === 'joined')
  const links = join.links ?? []
  return (
    <View>
      <SectionHeader
        first
        title={t('fleet.join.workers.title', 'Joined workers ({{n}})', { n: workers.length })}
      />
      <ListGroup>
        <ListRow
          title={t('fleet.join.generate', 'Generate worker join link…')}
          accent
          onPress={() => sheets.open({ kind: 'linkTtl' })}
        />
        {links.length > 0 ? (
          <ListRow
            title={t('fleet.join.links.title', 'Join links ({{active}} active of {{n}})', {
              active: links.filter((link) => joinLinkIsActive(link, nowMs)).length,
              n: links.length
            })}
            navigates
            onPress={() => sheets.open({ kind: 'links' })}
          />
        ) : null}
        {workers.map((worker) => (
          <ListRow
            key={worker.environmentId}
            title={worker.name}
            subtitle={[
              worker.pool
                ? t('fleet.join.workers.pool', 'pool {{name}}', { name: worker.pool })
                : t('fleet.join.workers.hostLink', 'own link'),
              t('fleet.join.workers.joined', 'joined {{age}}', {
                age: fleetAge(t, worker.joinedAt, nowMs)
              })
            ].join(' · ')}
            value={
              worker.connected
                ? t('fleet.join.workers.connected', 'connected')
                : t('fleet.join.workers.offline', 'not connected')
            }
            valueColor={worker.connected ? colors.statusGreen : colors.textSecondary}
            navigates
            onPress={() => sheets.open({ kind: 'worker', worker })}
          />
        ))}
      </ListGroup>
    </View>
  )
}

/** Joinable pools on the Pools tab: create one, or open one's details to copy. */
export function MobileJoinablePools({
  join,
  sheets
}: {
  join: MobileWorkerJoin
  sheets: WorkerJoinSheets
}) {
  const t = useMobileTranslation()
  const pools = join.pools ?? []
  return (
    <View>
      <SectionHeader first title={t('fleet.join.card.joinablePools', 'Joinable pools')} />
      <ListGroup>
        <ListRow
          title={t('fleet.join.createPool', 'Create joinable pool…')}
          accent
          onPress={() => sheets.open({ kind: 'createPool' })}
        />
        {pools.map((details) => (
          <ListRow
            key={details.pool.name}
            title={details.pool.name}
            subtitle={details.pool.namespace}
            value={t('fleet.host.workersOf', '{{n}} of {{max}}', {
              n: details.members,
              max: details.pool.maxMembers
            })}
            navigates
            onPress={() => sheets.open({ kind: 'pool', details })}
          />
        ))}
      </ListGroup>
    </View>
  )
}
