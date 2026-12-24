import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { formatMib } from '../../../../../shared/orchestration/hosts/host-resources-contract'
import type { JoinablePoolDetails } from '../../../../../shared/orchestration/worker-join/worker-join-contract'
import { FleetMeter } from '../FleetMeter'
import type { WorkerJoin } from './use-worker-join'
import type { WorkerJoinDialogs } from './worker-join-dialog-state'
import { JoinablePoolActions } from './JoinablePoolActions'

/** A joinable pool: its seats, pod size and image, and how to install it. */
export function JoinablePoolCard({
  details,
  join,
  dialogs
}: {
  details: JoinablePoolDetails
  join: WorkerJoin
  dialogs: WorkerJoinDialogs
}): React.JSX.Element {
  const t = useTranslate()
  const { pool, coordinator } = details
  const rows: [string, string][] = [
    [
      t('fleet.join.card.coordinator', 'Coordinator'),
      `${coordinator.addresses.join(', ')} : ${coordinator.port}`
    ],
    [t('fleet.join.pool.namespace', 'Namespace'), pool.namespace],
    [t('fleet.join.pool.image', 'Image'), pool.image],
    [
      t('fleet.join.card.podSize', 'Per pod'),
      t('fleet.join.card.podSizeText', '{{cpu}} CPU · {{ram}} RAM · agents: {{agents}}', {
        cpu: pool.size.cpu,
        ram: formatMib(pool.size.memoryMib),
        agents:
          pool.memberMaxWorkers === null
            ? t('fleet.join.card.agentsAuto', 'auto')
            : String(pool.memberMaxWorkers)
      })
    ],
    [
      t('fleet.join.card.disk', 'Disk'),
      pool.persistentStorage === false
        ? t('fleet.join.card.diskTemporary', 'temporary (a restarted pod starts empty)')
        : `${pool.storageGib} GiB${pool.storageClass ? ` · ${pool.storageClass}` : ''}`
    ]
  ]
  return (
    <section className="rounded-lg border border-border p-3" data-fleet-joinable-pool={pool.name}>
      <header className="flex items-center gap-2">
        <h3 className="min-w-0 flex-1 truncate text-sm font-semibold">
          {pool.name}
          <span className="font-normal text-muted-foreground">
            {' · '}
            {t('fleet.join.card.joinable', 'joinable')}
          </span>
        </h3>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={t('fleet.join.deletePoolDialog.confirm', 'Delete pool')}
          onClick={() => dialogs.open({ kind: 'deletePool', pool: pool.name })}
        >
          <Trash2 className="size-3.5" />
        </Button>
      </header>
      <div className="mt-2">
        <FleetMeter
          label={t('fleet.join.card.seats', 'Seats')}
          used={details.members}
          limit={pool.maxMembers}
          text={
            details.members === 0
              ? t('fleet.join.card.waiting', 'Waiting for members (0/{{max}})', {
                  max: pool.maxMembers
                })
              : t('fleet.host.workersOf', '{{n}} of {{max}}', {
                  n: details.members,
                  max: pool.maxMembers
                })
          }
        />
      </div>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="min-w-0 truncate font-mono" title={value}>
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <JoinablePoolActions details={details} join={join} />
    </section>
  )
}
