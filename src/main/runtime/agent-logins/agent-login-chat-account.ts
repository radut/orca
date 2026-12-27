import { LOCAL_EXECUTION_HOST_ID } from '#shared/execution-host/execution-host'
import type { AgentSessionRecord } from '#shared/agent-session/lifecycle/agent-session-record'
import { withRecord, type AgentLoginSlotService } from './agent-login-slot-service'
import { linkedLoginSelection } from '../../agent-login-route/agent-login-selection-route'

export function linkedChatAccount(record: Pick<AgentSessionRecord, 'provider' | 'location'>) {
  if (
    (record.provider !== 'claude' && record.provider !== 'codex') ||
    record.location.executionHostId !== LOCAL_EXECUTION_HOST_ID ||
    record.location.wslDistro !== null
  ) {
    return null
  }
  return linkedLoginSelection(record.provider)
}

export async function noteLinkedChatUsageLimit(
  slots: AgentLoginSlotService | null,
  record: AgentSessionRecord,
  accountId: string,
  resetsAt: number | undefined,
  turnEndedAt: number | undefined
): Promise<void> {
  if (!slots || !linkedChatAccount(record)) {
    return
  }
  const now = Date.now()
  const until = resetsAt && resetsAt > 0 ? resetsAt : (turnEndedAt ?? 0) + 30 * 60_000
  if (until <= now) {
    return
  }
  const agent = record.provider
  await slots.mutate(async (state) => {
    const slot = state.agents[agent]
    if (!slot?.adopted || (slot.chatExhaustedUntil?.[accountId] ?? 0) >= until) {
      return { result: undefined }
    }
    const login = (await slots.entries(agent, state, { usage: false })).find(
      (entry) => entry.id === accountId
    )
    if (!login) {
      return { result: undefined }
    }
    return {
      state: withRecord(state, agent, {
        ...slot,
        chatExhaustedUntil: Object.fromEntries([
          ...Object.entries(slot.chatExhaustedUntil ?? {}).filter(([, reset]) => reset > now),
          [accountId, until]
        ])
      }),
      result: undefined
    }
  })
}
