import { useEffect, useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { RailPage, RailPageScroll } from '@/components/rail-page/RailPage'
import { RailPageHeader, RailPageRefreshButton } from '@/components/rail-page/RailPageHeader'
import type { FleetSnapshot } from '../../../../shared/orchestration/fleet-dashboard/fleet-dashboard-contract'
import { fleetCoordinatorLabel } from '../../../../shared/orchestration/fleet-dashboard/fleet-dashboard-text'
import { FLEET_SNAPSHOT_UNREADABLE, useFleetDashboard } from './use-fleet-dashboard'
import { useFleetActions, type FleetActions } from './use-fleet-actions'
import { FleetHostCard } from './FleetHostCard'
import { FleetPoolCard } from './FleetPoolCard'
import { FleetEventList } from './FleetEventList'
import { FleetActionDialogs } from './FleetActionDialogs'
import { projectName } from './FleetLimitDialogs'
import { useStructuredAgentSessionHostCapabilityState } from '@/runtime/native-chat/host-capabilities/structured-agent-session-host-capability'
import { WORKER_JOIN_CAPABILITY } from '../../../../shared/orchestration/worker-join/worker-join-contract'
import { useWorkerJoin, type WorkerJoin } from './worker-join/use-worker-join'
import {
  useWorkerJoinDialogs,
  type WorkerJoinDialogs as JoinDialogs
} from './worker-join/worker-join-dialog-state'
import { WorkerJoinDialogs } from './worker-join/WorkerJoinDialogs'
import { JoinedWorkersSection } from './worker-join/JoinedWorkersSection'
import { JoinablePoolCard } from './worker-join/JoinablePoolCard'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { appStoreActions } from '@/store/actions'

type FleetTab = 'hosts' | 'pools' | 'events'

function isFleetTab(value: string): value is FleetTab {
  return value === 'hosts' || value === 'pools' || value === 'events'
}

/** One place for the coordinator's hosts, pools and their history, with the owner's actions. */
export default function FleetPage(): React.JSX.Element {
  const t = useTranslate()
  const closePage = appStoreActions.closeFleetPage
  const view = useAppStoreKey('fleetView')
  const target = view.target
  const state = useFleetDashboard(target)
  const actions = useFleetActions(target, state.reload)
  const [tab, setTab] = useState<FleetTab>('hosts')
  const snapshot = state.snapshot
  const nowMs = snapshot ? Date.parse(snapshot.at) : 0
  const joinable =
    useStructuredAgentSessionHostCapabilityState(target, WORKER_JOIN_CAPABILITY) === 'supported'
  const join = useWorkerJoin(target, joinable, snapshot?.at ?? null)
  const dialogs = useWorkerJoinDialogs()
  const openDialog = dialogs.open
  // A sidebar menu opened the page for one of its dialogs; each open asks once.
  useEffect(() => {
    if (!joinable || view.intent === null) {
      return
    }
    setTab(view.intent === 'joinablePool' ? 'pools' : 'hosts')
    openDialog({ kind: view.intent === 'joinablePool' ? 'pool' : 'link' })
  }, [joinable, openDialog, view.intent, view.seq])
  const joinTab = joinable ? { join, dialogs } : null
  return (
    <RailPage as="main">
      <RailPageHeader
        title={
          view.label
            ? t('fleet.page.titleOf', 'Fleet of {{name}}', { name: view.label })
            : t('fleet.page.title', 'Fleet')
        }
        meta={snapshot ? fleetCoordinatorLabel(t, snapshot.coordinator, nowMs) : undefined}
        close={{
          label: t('fleet.page.close', 'Close Fleet'),
          tooltip: t('fleet.page.close', 'Close Fleet'),
          onClose: closePage
        }}
        actions={
          <RailPageRefreshButton
            label={t('fleet.page.refresh', 'Ask hosts now')}
            busy={state.refreshing}
            onRefresh={() => void state.refresh()}
          />
        }
      />
      <RailPageScroll as="section" className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto">
        <div className="rail-page-row-gutter space-y-3 py-3">
          {state.error ? (
            <p role="alert" className="text-sm text-destructive">
              {state.error === FLEET_SNAPSHOT_UNREADABLE
                ? t(
                    'fleet.page.unreadable',
                    'The coordinator answered in a form this Orca cannot read. Update Orca on both sides.'
                  )
                : t('fleet.page.error', 'The coordinator did not answer: {{reason}}', {
                    reason: state.error
                  })}
            </p>
          ) : null}
          {snapshot === null ? (
            <p className="text-sm text-muted-foreground">
              {t('fleet.page.loading', 'Reading the fleet…')}
            </p>
          ) : (
            <Tabs
              value={tab}
              onValueChange={(value) => setTab(isFleetTab(value) ? value : 'hosts')}
            >
              <TabsList>
                <TabsTrigger value="hosts">
                  {t('fleet.tab.hosts', 'Hosts ({{n}})', { n: snapshot.hosts.items.length })}
                </TabsTrigger>
                <TabsTrigger value="pools">
                  {t('fleet.tab.pools', 'Pools ({{n}})', { n: snapshot.pools.items.length })}
                </TabsTrigger>
                <TabsTrigger value="events">{t('fleet.tab.events', 'Events')}</TabsTrigger>
              </TabsList>
              <TabsContent value="hosts">
                <div className="mt-3 space-y-3">
                  <FleetHostsTab
                    snapshot={snapshot}
                    nowMs={nowMs}
                    actions={actions}
                    joinTab={joinTab}
                    selfLabel={view.label}
                  />
                </div>
              </TabsContent>
              <TabsContent value="pools">
                <div className="mt-3 space-y-3">
                  <FleetPoolsTab
                    snapshot={snapshot}
                    nowMs={nowMs}
                    actions={actions}
                    joinTab={joinTab}
                  />
                </div>
              </TabsContent>
              <TabsContent value="events">
                <div className="mt-3">
                  <SectionError error={snapshot.events.error} />
                  <FleetEventList events={snapshot.events.items} />
                </div>
              </TabsContent>
            </Tabs>
          )}
        </div>
      </RailPageScroll>
      <FleetActionDialogs
        actions={actions}
        hosts={snapshot?.hosts.items ?? []}
        target={target}
        selfLabel={view.label}
      />
      {joinTab ? <WorkerJoinDialogs join={join} dialogs={dialogs} /> : null}
    </RailPage>
  )
}

function SectionError({ error }: { error: string | undefined }): React.JSX.Element | null {
  const t = useTranslate()
  return error ? (
    <p role="alert" className="text-sm text-destructive">
      {t('fleet.page.sectionError', 'Not available: {{reason}}', { reason: error })}
    </p>
  ) : null
}

type JoinTab = { join: WorkerJoin; dialogs: JoinDialogs } | null

function FleetHostsTab({
  snapshot,
  nowMs,
  actions,
  joinTab,
  selfLabel
}: {
  snapshot: FleetSnapshot
  nowMs: number
  actions: FleetActions
  joinTab: JoinTab
  selfLabel: string | null
}): React.JSX.Element {
  const t = useTranslate()
  const members = snapshot.hosts.items
  return (
    <>
      <SectionError error={snapshot.hosts.error} />
      {joinTab ? (
        <JoinedWorkersSection
          join={joinTab.join}
          dialogs={joinTab.dialogs}
          hosts={members}
          actions={actions}
          nowMs={nowMs}
        />
      ) : null}
      {members.length <= 1 && snapshot.pools.items.length === 0 && !joinTab ? (
        <p className="text-sm text-muted-foreground">
          {t(
            'fleet.page.empty',
            'Only this coordinator is here. Pair a server (Settings → Servers) or declare a pool with `orca pool-set` to place work elsewhere.'
          )}
        </p>
      ) : null}
      {members.map((host) => (
        <FleetHostCard
          key={host.environmentId}
          host={host}
          nowMs={nowMs}
          actions={actions}
          selfLabel={selfLabel}
        />
      ))}
    </>
  )
}

function FleetPoolsTab({
  snapshot,
  nowMs,
  actions,
  joinTab
}: {
  snapshot: FleetSnapshot
  nowMs: number
  actions: FleetActions
  joinTab: JoinTab
}): React.JSX.Element {
  const t = useTranslate()
  const joinablePools = joinTab?.join.pools.items ?? []
  return (
    <>
      <SectionError error={snapshot.pools.error} />
      {joinTab ? (
        <div className="flex justify-end">
          <Button
            size="sm"
            variant="outline"
            onClick={() => joinTab.dialogs.open({ kind: 'pool' })}
          >
            {t('fleet.join.createPool', 'Create joinable pool…')}
          </Button>
        </div>
      ) : null}
      {joinTab ? <SectionError error={joinTab.join.pools.error ?? undefined} /> : null}
      {joinTab
        ? joinablePools.map((details) => (
            <JoinablePoolCard
              key={details.pool.name}
              details={details}
              join={joinTab.join}
              dialogs={joinTab.dialogs}
            />
          ))
        : null}
      {snapshot.pools.items.length === 0 && joinablePools.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t(
            'fleet.pools.empty',
            'No pools. A pool grows and suspends hosts on demand, for example Kubernetes pods.'
          )}
        </p>
      ) : null}
      {snapshot.pools.items.map((pool) => (
        <FleetPoolCard
          key={pool.pool.name}
          pool={pool}
          hosts={snapshot.hosts.items}
          nowMs={nowMs}
          actions={actions}
        />
      ))}
      <SectionError error={snapshot.projects.error} />
      {snapshot.projects.items.length > 0 ? (
        <section className="rounded-lg border border-border p-3">
          <h3 className="mb-2 text-sm font-semibold">
            {t('fleet.projects.title', 'Project limits')}
          </h3>
          <ul className="space-y-1 text-xs">
            {snapshot.projects.items.map((project) => (
              <li key={project.projectKey} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate">
                  {projectName(project.projectKey)}
                  <span className="text-muted-foreground">
                    {' · '}
                    {t('fleet.host.workersOf', '{{n}} of {{max}}', {
                      n: project.running,
                      max: project.maxWorkers
                    })}
                  </span>
                </span>
                <Button variant="ghost" size="xs" onClick={() => actions.askProjectLimit(project)}>
                  {t('fleet.action.edit', 'Edit…')}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  )
}
