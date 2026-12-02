import { MoreHorizontal } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import type { FleetHost } from '../../../../../shared/orchestration/fleet-dashboard/fleet-dashboard-contract'
import type { JoinedWorker } from '../../../../../shared/orchestration/worker-join/worker-join-contract'
import { fleetAge } from '../../../../../shared/orchestration/fleet-dashboard/fleet-dashboard-text'
import type { FleetActions } from '../use-fleet-actions'
import type { WorkerJoin } from './use-worker-join'
import type { WorkerJoinDialogs } from './worker-join-dialog-state'
import { WorkerJoinLinksList } from './WorkerJoinLinksList'

/** Machines that joined with a link, grouped by machine; the header carries the join actions. */
export function JoinedWorkersSection({
  join,
  dialogs,
  hosts,
  actions,
  nowMs
}: {
  join: WorkerJoin
  dialogs: WorkerJoinDialogs
  hosts: FleetHost[]
  actions: FleetActions
  nowMs: number
}): React.JSX.Element {
  const t = useTranslate()
  const workers = (join.workers.items ?? []).filter((w) => w.state === 'joined')
  // Joined workers only (bounded by the coordinator's seats), one group per machine.
  const workerGroups = groupByMachine(workers)
  return (
    <section className="rounded-lg border border-border p-3" data-fleet-joined-workers>
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <header className="flex items-center gap-2">
            <h3 className="flex-1 text-sm font-semibold">
              {t('fleet.join.workers.title', 'Joined workers ({{n}})', { n: workers.length })}
            </h3>
            <Button size="xs" variant="outline" onClick={() => dialogs.open({ kind: 'link' })}>
              {t('fleet.join.generate', 'Generate worker join link…')}
            </Button>
          </header>
        </ContextMenuTrigger>
        <ContextMenuContent>
          <ContextMenuItem onSelect={() => dialogs.open({ kind: 'link' })}>
            {t('fleet.join.generate', 'Generate worker join link…')}
          </ContextMenuItem>
          <ContextMenuItem onSelect={() => dialogs.open({ kind: 'pool' })}>
            {t('fleet.join.createPool', 'Create joinable pool…')}
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
      {join.workers.error ? (
        <p role="alert" className="mt-2 text-xs text-destructive">
          {t('fleet.page.sectionError', 'Not available: {{reason}}', {
            reason: join.workers.error
          })}
        </p>
      ) : workers.length === 0 ? (
        <p className="mt-2 text-xs text-muted-foreground">
          {t(
            'fleet.join.workers.empty',
            'No machine has joined yet. Generate a join link and run `orca join -` on the machine.'
          )}
        </p>
      ) : (
        <ul className="mt-2 space-y-2">
          {workerGroups.map((servers) => (
            <li key={servers[0].machineKey} className="space-y-1">
              {servers.length > 1 ? (
                <p className="text-xs text-muted-foreground">
                  {t('fleet.join.workers.machine', 'One machine, {{n}} servers', {
                    n: servers.length
                  })}
                </p>
              ) : null}
              {servers.map((worker) => (
                <JoinedWorkerRow
                  key={worker.environmentId}
                  worker={worker}
                  host={hosts.find((h) => h.environmentId === worker.environmentId)}
                  actions={actions}
                  dialogs={dialogs}
                  nowMs={nowMs}
                />
              ))}
            </li>
          ))}
        </ul>
      )}
      <WorkerJoinLinksList join={join} nowMs={nowMs} />
    </section>
  )
}

function groupByMachine(workers: JoinedWorker[]): JoinedWorker[][] {
  const groups = new Map<string, JoinedWorker[]>()
  for (const worker of workers) {
    groups.set(worker.machineKey, [...(groups.get(worker.machineKey) ?? []), worker])
  }
  return [...groups.values()]
}

function JoinedWorkerRow({
  worker,
  host,
  actions,
  dialogs,
  nowMs
}: {
  worker: JoinedWorker
  host: FleetHost | undefined
  actions: FleetActions
  dialogs: WorkerJoinDialogs
  nowMs: number
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div
      className="flex items-center gap-2 text-xs"
      data-fleet-joined-worker={worker.environmentId}
    >
      <span
        className={cn(
          'size-2 shrink-0 rounded-full',
          worker.connected ? 'bg-status-success' : 'bg-muted-foreground/50'
        )}
        aria-hidden
      />
      <span className="min-w-0 flex-1 truncate">
        <span className="font-medium">{worker.name}</span>
        <span className="text-muted-foreground">
          {' · '}
          {worker.connected
            ? t('fleet.join.workers.connected', 'connected')
            : t('fleet.join.workers.offline', 'not connected')}
          {' · '}
          {worker.pool
            ? t('fleet.join.workers.pool', 'pool {{name}}', { name: worker.pool })
            : t('fleet.join.workers.hostLink', 'own link')}
          {' · '}
          {t('fleet.join.workers.joined', 'joined {{age}}', {
            age: fleetAge(t, worker.joinedAt, nowMs)
          })}
        </span>
      </span>
      {host?.drain ? (
        <Badge variant="secondary">{t('fleet.host.draining', 'Draining')}</Badge>
      ) : null}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t('fleet.join.workers.actions', 'Worker actions for {{name}}', {
              name: worker.name
            })}
          >
            <MoreHorizontal className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {host && !host.drain ? (
            <DropdownMenuItem onSelect={() => actions.askDrain(host)}>
              {t('fleet.action.drain', 'Drain…')}
            </DropdownMenuItem>
          ) : null}
          {host?.drain ? (
            <DropdownMenuItem onSelect={() => actions.undrain(host)}>
              {t('fleet.action.undrain', 'Undrain')}
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => dialogs.open({ kind: 'remove', worker })}
          >
            {t('fleet.join.remove', 'Remove…')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
