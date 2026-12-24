import React, { useMemo, useState } from 'react'
import { Gauge, Network } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { Button } from '@/components/ui/button'
import { useAppStore } from '@/store/index'
import { appStoreActions } from '@/store/actions'
import { useTranslate } from '@/i18n/use-translate'
import { formatMib } from '../../../../../shared/orchestration/hosts/host-resources-contract'
import { STATUS_BAR_CONTEXT_MENU_EXEMPT_PROPS } from '../composition/status-bar-context-menu-policy'
import {
  countAgentsStartedTodayOnHost,
  selectActiveUsageHostId,
  usageHostTarget
} from './host-usage-active-host'
import { hostRamGib } from '../../../../../shared/orchestration/hosts/host-usage-numbers'
import type { HostResources } from '../../../../../shared/orchestration/hosts/host-resources-contract'
import { hostResourceLevels } from '../../../../../shared/orchestration/fleet-dashboard/fleet-host-resource-history-contract'
import {
  hostResourceMetrics,
  type HostMetric,
  type HostMetricId
} from '../../../../../shared/orchestration/fleet-dashboard/fleet-host-metrics'
import type { Translate } from '@/i18n/use-translate'
import { HostMetricBar } from '../../fleet/FleetHostMetricBars'
import { revealFleetHost } from './reveal-fleet-host'
import { useHostUsage } from './use-host-usage'
import { useHostAgents } from '../../fleet/use-host-agents'
import { HostUsageDetailList } from './HostUsageDetailList'
import { HostUsageFleetSections } from './HostUsageFleetSections'
import { useFleetDashboard } from '../../fleet/use-fleet-dashboard'
import { useFleetHistory } from '../../fleet/use-fleet-history'
import type { FleetHistory } from '../../../../../shared/orchestration/fleet-dashboard/fleet-history-contract'
import { fleetOffer } from '../../fleet/fleet-coordinators'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { useAppStoreKey } from '@/store/use-app-store-keys'

/** CPU, memory and disk of the host the focused workspace runs on; hidden when it reports none. */
export function HostUsageStatusSegment(): React.JSX.Element | null {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const hostId = useAppStore(selectActiveUsageHostId)
  const target = useMemo(() => usageHostTarget(hostId), [hostId])
  const contactKey = useAppStoreKey(
    'runtimeStatusByEnvironmentId',
    (runtimeStatusByEnvironmentId) => {
      const status =
        target?.kind === 'environment'
          ? runtimeStatusByEnvironmentId.get(target.environmentId)
          : undefined
      return `${status?.connectionGeneration ?? 0}:${status?.hostContactEpoch ?? 0}`
    }
  )
  const reading = useHostUsage(target, contactKey)
  const environmentName = useAppStoreKey('runtimeEnvironments', (runtimeEnvironments) =>
    target?.kind === 'environment'
      ? (runtimeEnvironments.find((env) => env.id === target.environmentId)?.name ?? null)
      : null
  )
  const fleetOn = useAppStoreKey(
    'settings',
    (settings) => settings?.experimentalFleetDashboard === true
  )
  const openFleetPage = appStoreActions.openFleetPage
  const coordinates = useAppStoreKey(
    'runtimeStatusByEnvironmentId',
    (runtimeStatusByEnvironmentId) =>
      target?.kind === 'environment'
        ? fleetOffer(runtimeStatusByEnvironmentId.get(target.environmentId)) !== 'none'
        : fleetOn
  )
  // Why: read only while the details are open; the same host read the Fleet row shows.
  const hostAgents = useHostAgents(target, null, open)
  const agents = hostAgents.kind === 'agents' ? hostAgents.agents : null
  const startedToday = useAppStore((s) =>
    open && hostId ? countAgentsStartedTodayOnHost(s, hostId) : 0
  )

  if (!reading || !target) {
    return null
  }
  const res = reading.resources
  const hostName =
    environmentName ?? reading.machineName ?? t('statusBar.hostUsage.thisComputer', 'This computer')
  const metrics = hostResourceMetrics(t, hostResourceLevels(res)).filter(
    (metric) => metric.id !== 'slots'
  )
  const lines = metrics.map((metric) => hostUsageLine(t, metric, res))
  const letters: Record<HostMetricId, string> = {
    cpu: t('statusBar.hostUsage.cpuLetter', 'C'),
    memory: t('statusBar.hostUsage.ramLetter', 'M'),
    disk: t('statusBar.hostUsage.diskLetter', 'D'),
    slots: ''
  }
  const fleetHostId = target.kind === 'environment' ? target.environmentId : 'local'

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <button
              type="button"
              {...STATUS_BAR_CONTEXT_MENU_EXEMPT_PROPS}
              data-host-usage-segment=""
              className="inline-flex cursor-pointer items-center gap-1.5 rounded px-1 py-0.5 whitespace-nowrap hover:bg-accent/70"
              aria-label={t('statusBar.hostUsage.aria', 'Host usage on {{host}}: {{summary}}', {
                host: hostName,
                summary: lines.join(', ')
              })}
            >
              <Gauge className="size-3 shrink-0 text-muted-foreground" />
              <span className="flex h-[1lh] items-center gap-1.5 text-2xs" aria-hidden>
                {/* Why: with no number beside it, an empty bar for an unmeasured value would read as 0%. */}
                {metrics
                  .filter((metric) => metric.percent !== null)
                  .map((metric) => (
                    <span key={metric.id} className="flex items-center gap-0.5">
                      <span className="text-3xs leading-none font-medium text-muted-foreground">
                        {letters[metric.id]}
                      </span>
                      {/* Why: the row never wraps, so bars give width as the window narrows; bg-muted is the frame's colour. */}
                      <HostMetricBar
                        metric={metric}
                        className="h-1.5 w-[clamp(1rem,3.2vw,3rem)] bg-foreground/10"
                      />
                    </span>
                  ))}
              </span>
            </button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={6}>
          <div className="font-medium">
            {t('statusBar.hostUsage.tooltip', 'Usage on {{host}}', { host: hostName })}
          </div>
          {lines.map((line, index) => (
            <div key={metrics[index].id} className="tabular-nums">
              {line}
            </div>
          ))}
        </TooltipContent>
      </Tooltip>
      <PopoverContent
        side="top"
        align="end"
        sideOffset={8}
        {...STATUS_BAR_CONTEXT_MENU_EXEMPT_PROPS}
        className="flex max-h-[var(--radix-popover-content-available-height)] w-80 max-w-[calc(100vw-2rem)] flex-col"
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        <div className="flex shrink-0 items-center gap-1.5 border-b border-border px-3 py-1.5 text-[11px] font-medium text-foreground">
          <Gauge className="size-3 shrink-0 text-muted-foreground" />
          <span className="truncate">{hostName}</span>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto scrollbar-sleek">
          {coordinates ? (
            <HostUsageFleet
              target={target}
              details={(history) => (
                <HostUsageDetailList
                  resources={res}
                  history={history}
                  agents={agents}
                  startedToday={startedToday}
                />
              )}
              onOpenHost={(environmentId) => {
                setOpen(false)
                openFleetPage(
                  target.kind === 'environment' && environmentName
                    ? { target, label: environmentName }
                    : { target }
                )
                revealFleetHost(environmentId)
              }}
            />
          ) : (
            <HostUsageDetailList
              resources={res}
              history={null}
              agents={agents}
              startedToday={startedToday}
            />
          )}
        </div>
        {fleetOn ? (
          <div className="shrink-0 border-t border-border px-2 py-1.5">
            <Button
              variant="ghost"
              size="xs"
              className="w-full justify-start"
              onClick={() => {
                setOpen(false)
                openFleetPage()
                revealFleetHost(fleetHostId)
              }}
            >
              <Network />
              {t('statusBar.hostUsage.openInFleet', 'Show in Fleet')}
            </Button>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  )
}

/** "CPU 2% · load 0.3 · 8 cores", "Memory 4.7 of 7.8 GiB", "Disk 214.0 GiB free of 500.0 GiB". */
function hostUsageLine(t: Translate, metric: HostMetric, res: HostResources): string {
  switch (metric.id) {
    case 'cpu':
      return metric.percent === null
        ? t('statusBar.hostUsage.cpuDetailNoLoad', 'CPU {{detail}}', { detail: metric.detail })
        : t('statusBar.hostUsage.cpuDetail', 'CPU {{percent}}% · {{detail}}', {
            percent: Math.round(metric.percent),
            detail: metric.detail
          })
    case 'memory':
      return t('statusBar.hostUsage.ramDetail', 'Memory {{used}} of {{total}} GiB', hostRamGib(res))
    case 'disk': {
      if (res.diskFreeMib === null) {
        return ''
      }
      const free = formatMib(res.diskFreeMib)
      const total = res.diskTotalMib ?? null
      return total === null
        ? t('statusBar.hostUsage.diskFree', 'Disk {{free}} free', { free })
        : t('statusBar.hostUsage.diskFreeOf', 'Disk {{free}} free of {{total}}', {
            free,
            total: formatMib(total)
          })
    }
    case 'slots':
      return ''
  }
}

/** The coordinator's fleet and history, read once each time the details open. */
function HostUsageFleet({
  target,
  details,
  onOpenHost
}: {
  target: RuntimeClientTarget
  details: (history: FleetHistory | null) => React.JSX.Element
  onOpenHost: (environmentId: string) => void
}): React.JSX.Element {
  const { snapshot } = useFleetDashboard(target, false)
  const { history } = useFleetHistory(target, snapshot?.at ?? null, true)
  const data = useMemo(
    () => (snapshot ? { hosts: snapshot.hosts.items, pools: snapshot.pools.items, history } : null),
    [history, snapshot]
  )
  return (
    <>
      {details(history)}
      {data ? <HostUsageFleetSections data={data} onOpenHost={onOpenHost} /> : null}
    </>
  )
}
