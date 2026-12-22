import React, { useMemo, useState } from 'react'
import { Gauge, Network } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { Button } from '@/components/ui/button'
import { useAppStore } from '@/store/index'
import { useTranslate } from '@/i18n/use-translate'
import { formatMib } from '../../../../../shared/orchestration/hosts/host-resources-contract'
import { STATUS_BAR_CONTEXT_MENU_EXEMPT_PROPS } from '../composition/status-bar-context-menu-policy'
import {
  countLiveAgentsOnHost,
  selectActiveUsageHostId,
  usageHostTarget
} from './host-usage-active-host'
import {
  formatHostRamShort,
  hostCpuLoadPercent,
  hostRamUsedMib
} from '../../../../../shared/orchestration/hosts/host-usage-numbers'
import { revealFleetHost } from './reveal-fleet-host'
import { useHostUsage } from './use-host-usage'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import { appStoreActions } from '@/store/actions'

function DetailRow({ label, value }: { label: string; value: string }): React.JSX.Element {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="truncate tabular-nums text-foreground">{value}</dd>
    </div>
  )
}

/** CPU, RAM and disk of the host the focused workspace runs on; hidden when it reports none. */
export function HostUsageStatusSegment(): React.JSX.Element | null {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const hostId = useAppStore(selectActiveUsageHostId)
  const target = useMemo(() => usageHostTarget(hostId), [hostId])
  const contactKey = useAppStoreFields(['runtimeStatusByEnvironmentId'], (s) => {
    const status =
      target?.kind === 'environment'
        ? s.runtimeStatusByEnvironmentId.get(target.environmentId)
        : undefined
    return `${status?.connectionGeneration ?? 0}:${status?.hostContactEpoch ?? 0}`
  })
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
  // Why: only counted while the details are open; the closed segment never scans agent rows.
  const agents = useAppStore((s) => (open && hostId ? countLiveAgentsOnHost(s, hostId) : 0))

  if (!reading || !target) {
    return null
  }
  const res = reading.resources
  const cpu = hostCpuLoadPercent(res)
  const ram = formatHostRamShort(res)
  const hostName =
    environmentName ?? reading.machineName ?? t('statusBar.hostUsage.thisComputer', 'This computer')
  const cpuText =
    cpu === null ? null : t('statusBar.hostUsage.cpuShort', 'CPU {{value}}%', { value: cpu })
  const ramText = t('statusBar.hostUsage.ramShort', 'RAM {{value}}', { value: ram })
  const diskText =
    res.diskFreeMib === null
      ? null
      : t('statusBar.hostUsage.diskShort', '{{value}} free', { value: formatMib(res.diskFreeMib) })
  const summary = [cpuText, ramText, diskText].filter((part) => part !== null).join(' · ')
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
              className="inline-flex cursor-pointer items-center gap-1.5 rounded px-1 py-0.5 hover:bg-accent/70"
              aria-label={t('statusBar.hostUsage.aria', 'Host usage on {{host}}: {{summary}}', {
                host: hostName,
                summary
              })}
            >
              <Gauge className="size-3 text-muted-foreground" />
              <span className="text-[11px] font-medium tabular-nums text-muted-foreground">
                {summary}
              </span>
            </button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={6}>
          {t('statusBar.hostUsage.tooltip', 'Usage on {{host}}', { host: hostName })}
        </TooltipContent>
      </Tooltip>
      <PopoverContent
        side="top"
        align="end"
        sideOffset={8}
        {...STATUS_BAR_CONTEXT_MENU_EXEMPT_PROPS}
        className="w-72 max-w-[calc(100vw-2rem)]"
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        <div className="flex items-center gap-1.5 border-b border-border px-3 py-1.5 text-[11px] font-medium text-foreground">
          <Gauge className="size-3 shrink-0 text-muted-foreground" />
          <span className="truncate">{hostName}</span>
        </div>
        <dl className="flex flex-col gap-1 px-3 py-2 text-[11px]">
          <DetailRow
            label={t('statusBar.hostUsage.cpuLabel', 'CPUs')}
            value={String(res.cpuCount)}
          />
          {res.load1 !== null ? (
            <DetailRow
              label={t('statusBar.hostUsage.loadLabel', 'Load (1 min)')}
              value={`${res.load1.toFixed(2)} · ${cpu ?? 0}%`}
            />
          ) : null}
          <DetailRow
            label={t('statusBar.hostUsage.ramLabel', 'Memory')}
            value={t('statusBar.hostUsage.ramDetail', '{{used}} of {{total}} used', {
              used: formatMib(hostRamUsedMib(res)),
              total: formatMib(res.ramTotalMib)
            })}
          />
          {res.diskFreeMib !== null ? (
            <DetailRow
              label={t('statusBar.hostUsage.diskLabel', 'Disk free')}
              value={formatMib(res.diskFreeMib)}
            />
          ) : null}
          <DetailRow
            label={t('statusBar.hostUsage.agentsLabel', 'Agents running')}
            value={String(agents)}
          />
        </dl>
        {fleetOn ? (
          <div className="border-t border-border px-2 py-1.5">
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
