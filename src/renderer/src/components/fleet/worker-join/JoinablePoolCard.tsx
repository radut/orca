import { useState } from 'react'
import { toast } from 'sonner'
import { Copy, Download, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { formatMib } from '../../../../../shared/orchestration/hosts/host-resources-contract'
import type { JoinablePoolDetails } from '../../../../../shared/orchestration/worker-join/worker-join-contract'
import { joinablePoolDetailsText } from '../../../../../shared/orchestration/fleet-dashboard/worker-join-display'
import { FleetMeter } from '../FleetMeter'
import type { WorkerJoin } from './use-worker-join'
import type { WorkerJoinDialogs } from './worker-join-dialog-state'
import { copyText } from './worker-join-labels'

/** A joinable pool's copy-paste details and its archive: chart, join Secret and a two-step README. */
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
  const [saving, setSaving] = useState(false)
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
  const current = join.image?.workerImage
  const switchToCurrentImage =
    current && current.image !== pool.image
      ? async (): Promise<void> => {
          const { createdAt: _createdAt, ...input } = pool
          if (await join.createPool({ ...input, image: current.image })) {
            toast.success(
              t(
                'fleet.join.card.imageUpdated',
                'Image updated. Download the chart again and run helm upgrade to roll it out.'
              )
            )
          }
        }
      : null
  const download = async (): Promise<void> => {
    setSaving(true)
    try {
      const bundle = await join.readBundle(pool.name)
      const saved = bundle
        ? await window.api.fs.saveDownloadedFile({
            suggestedName: bundle.fileName,
            content: bundle.base64,
            encoding: 'base64'
          })
        : null
      if (saved && !saved.canceled) {
        toast.success(
          t('fleet.join.card.saved', 'Saved. Apply the Secret, then helm install (see README.md).')
        )
      }
    } catch (error) {
      toast.error(
        t('fleet.join.card.saveFailed', 'Could not save the archive: {{reason}}', {
          reason: error instanceof Error ? error.message : String(error)
        })
      )
    }
    setSaving(false)
  }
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
          text={t('fleet.host.workersOf', '{{n}} of {{max}}', {
            n: details.members,
            max: pool.maxMembers
          })}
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
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" disabled={saving} onClick={() => void download()}>
          <Download className="size-3.5" />
          {t('fleet.join.card.download', 'Download archive')}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            void copyText(joinablePoolDetailsText(details)).then((ok) =>
              ok
                ? toast.success(t('fleet.join.card.copied', 'Pool details copied'))
                : toast.error(t('fleet.join.copyFailed', 'Could not reach the clipboard.'))
            )
          }
        >
          <Copy className="size-3.5" />
          {t('fleet.join.card.copy', 'Copy details')}
        </Button>
        {switchToCurrentImage ? (
          <Button size="sm" variant="outline" onClick={() => void switchToCurrentImage()}>
            {t('fleet.join.card.useCurrentImage', 'Use current worker image')}
          </Button>
        ) : null}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        {t(
          'fleet.join.card.archiveHint',
          'The archive holds the Helm chart, the join Secret (kept out of values.yaml) and a README with the two commands. Each download mints a fresh pool link.'
        )}
      </p>
    </section>
  )
}
