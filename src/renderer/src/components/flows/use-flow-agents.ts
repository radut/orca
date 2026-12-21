import { useMemo } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { getAgentCatalog, type AgentCatalogEntry } from '@/lib/agent-catalog/agent-catalog'
import { listedAgentIds } from '../../../../shared/agent-launch/picker/agent-launch-picker-listing'

/** The agents a step may use: the catalog minus the ones turned off in Settings. */
export function useFlowAgents(): { agents: AgentCatalogEntry[]; defaultAgent: string } {
  const disabled = useAppStoreKey('settings', (settings) => settings?.disabledTuiAgents)
  const preferred = useAppStoreKey('settings', (settings) => settings?.defaultTuiAgent)
  return useMemo(() => {
    const catalog = getAgentCatalog()
    const enabled = new Set(
      listedAgentIds({ detected: catalog.map((agent) => agent.id), disabled, kept: undefined })
    )
    const agents = catalog.filter((agent) => enabled.has(agent.id))
    const fallback = agents.find((agent) => agent.id === 'claude')?.id ?? agents[0]?.id ?? 'claude'
    const defaultAgent =
      typeof preferred === 'string' && agents.some((agent) => agent.id === preferred)
        ? preferred
        : fallback
    return { agents, defaultAgent }
  }, [disabled, preferred])
}
