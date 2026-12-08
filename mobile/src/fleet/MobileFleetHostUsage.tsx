import { useState } from 'react'
import { View } from 'react-native'
import { Gauge } from 'lucide-react-native'
import { ListGroup, ListRow, SectionHeader } from '../components/list/ListGroup'
import { MobileStateView } from '../components/feedback/MobileStateView'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { formatBytes } from '../../../src/shared/text/format-bytes'
import type { WorktreeMemory } from '../../../src/shared/diagnostics/process-stats-types'
import type { FleetHostMemoryState } from './use-mobile-fleet-host-memory'

/** Percent of one core, as desktop shows it (can pass 100 on several cores). */
function cpuValue(cpu: number): string {
  return cpu.toFixed(cpu >= 10 ? 0 : 1)
}

/** A host's workspaces by memory, as the desktop's resource usage lists them; a workspace opens to
 *  its terminals. */
export function MobileFleetHostUsage({ state }: { state: FleetHostMemoryState }) {
  const t = useMobileTranslation()
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set())
  if (state.kind !== 'sampled') {
    return (
      <MobileStateView
        icon={Gauge}
        loading={state.kind === 'loading'}
        title={
          state.kind === 'loading'
            ? t('fleet.usage.loading', 'Reading usage…')
            : state.kind === 'old'
              ? t('fleet.usage.old', 'Update Orca on this host to see its usage by workspace.')
              : t('fleet.usage.error', 'The host did not answer: {{reason}}', {
                  reason: state.message
                })
        }
      />
    )
  }
  const { worktrees } = state
  const total = worktrees.reduce((sum, wt) => sum + wt.memory, 0)
  const cpu = worktrees.reduce((sum, wt) => sum + wt.cpu, 0)
  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev)
      if (!next.delete(id)) {
        next.add(id)
      }
      return next
    })
  return (
    <View>
      <SectionHeader
        first
        title={t('fleet.usage.summary', '{{memory}} · CPU {{cpu}}% in {{n}} workspaces', {
          memory: formatBytes(total),
          cpu: cpuValue(cpu),
          n: worktrees.length
        })}
      />
      <ListGroup>
        {worktrees.length === 0 ? (
          <ListRow
            title={t('fleet.usage.empty', 'No terminals or agents run on this host.')}
            wrapTitle
          />
        ) : null}
        {worktrees.flatMap((wt) => {
          const expanded = open.has(wt.worktreeId)
          return [
            <ListRow
              key={wt.worktreeId}
              title={wt.worktreeName}
              subtitle={[
                wt.repoName !== wt.worktreeName ? wt.repoName : null,
                t('fleet.usage.terminals', '{{n}} terminals', { n: wt.sessions.length }),
                t('fleet.usage.cpu', 'CPU {{value}}%', { value: cpuValue(wt.cpu) })
              ]
                .filter((part): part is string => part !== null)
                .join(' · ')}
              value={formatBytes(wt.memory)}
              expanded={wt.sessions.length > 0 ? expanded : undefined}
              onPress={wt.sessions.length > 0 ? () => toggle(wt.worktreeId) : undefined}
            />,
            ...(expanded ? sessionRows(t, wt) : [])
          ]
        })}
      </ListGroup>
    </View>
  )
}

function sessionRows(t: ReturnType<typeof useMobileTranslation>, wt: WorktreeMemory) {
  return wt.sessions.map((session, index) => (
    <ListRow
      key={`${wt.worktreeId}:${session.sessionId}`}
      title={t('fleet.usage.terminal', 'Terminal {{n}}', { n: index + 1 })}
      subtitle={[
        session.pid > 0 ? t('fleet.usage.pid', 'pid {{pid}}', { pid: session.pid }) : null,
        t('fleet.usage.cpu', 'CPU {{value}}%', { value: cpuValue(session.cpu) })
      ]
        .filter((part): part is string => part !== null)
        .join(' · ')}
      subtitleMono
      value={formatBytes(session.memory)}
    />
  ))
}
