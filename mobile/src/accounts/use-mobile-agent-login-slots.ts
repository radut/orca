// One host's agent login links for the phone's accounts screen: read, change, and say what failed.
import { useCallback, useEffect, useState } from 'react'
import type {
  AgentLoginSlotView,
  AgentLoginSlotsState,
  AgentLoginView
} from '../../../src/shared/agent-logins/agent-login-slot-types'
import { formatUsageLimitResetClock } from '../../../src/shared/agent-session/failures/agent-session-usage-limit'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import type { RpcClient } from '../transport/rpc/rpc-client-contract'
import { errorMessage } from '../../../src/shared/errors/error-message'

type Translate = ReturnType<typeof useMobileTranslation>

/** The host's answer, read only when it has the shape this screen draws. */
function slotsState(value: unknown): AgentLoginSlotsState | null {
  return typeof value === 'object' &&
    value !== null &&
    'slots' in value &&
    Array.isArray(value.slots)
    ? { slots: value.slots.filter(isSlot) }
    : null
}

function isSlot(value: unknown): value is AgentLoginSlotView {
  return (
    typeof value === 'object' &&
    value !== null &&
    'agent' in value &&
    typeof value.agent === 'string' &&
    'logins' in value &&
    Array.isArray(value.logins)
  )
}

export function agentLoginSubtitle(login: AgentLoginView, t: Translate): string | undefined {
  if (!login.signedIn) {
    return t('accounts.loginSlots.notSignedIn', 'Not signed in yet')
  }
  if ('exhaustedUntil' in login) {
    return typeof login.exhaustedUntil === 'number'
      ? t('accounts.loginSlots.exhaustedUntil', 'Usage used up until {{time}}', {
          time: formatUsageLimitResetClock(login.exhaustedUntil)
        })
      : t('accounts.loginSlots.exhausted', 'Usage used up')
  }
  const used = login.usage.map((window) => `${Math.round(window.usedPercent)}%`).join(' · ')
  return used || undefined
}

export function useMobileAgentLoginSlots(
  client: RpcClient | null,
  reloadKey: number | string,
  onNotice: (notice: { title: string; message: string }) => void,
  onChanged?: () => void
): {
  state: AgentLoginSlotsState | null
  busy: boolean
  run: (method: string, params: Record<string, unknown>) => void
} {
  const t = useMobileTranslation()
  const [state, setState] = useState<AgentLoginSlotsState | null>(null)
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    if (!client) {
      return
    }
    const res = await client.sendRequest('accounts.loginSlots', undefined)
    // An older host has no login switching: nothing shows.
    setState(res.ok ? slotsState(res.result) : null)
  }, [client])
  useEffect(() => {
    void load().catch(() => setState(null))
  }, [load, reloadKey])
  const run = (method: string, params: Record<string, unknown>): void => {
    if (!client) {
      return
    }
    const failed = (message: string) =>
      onNotice({ title: t('accounts.loginSlots.failed', 'Could not change the account'), message })
    setBusy(true)
    void client
      .sendRequest(`accounts.${method}`, params)
      .then((res) => {
        if (res.ok) {
          setState(slotsState(res.result))
          onChanged?.()
        } else {
          failed(res.error.message)
        }
      })
      .catch((cause: unknown) => failed(errorMessage(cause)))
      .finally(() => setBusy(false))
  }
  return { state: client ? state : null, busy, run }
}
