import type {
  ClaudeManagedAccount,
  CodexManagedAccount
} from '../../../shared/agent-accounts/managed-account-types'
import {
  automaticAccountSwitchAfter,
  mergeAutomaticAccountSwitchHandledCuts,
  readAutomaticAccountSwitchHandledCuts,
  type AutomaticAccountSwitchProvider,
  type AutomaticAccountSwitchSettings
} from '../../../shared/settings/host-owned-settings'
import { restoreAutomaticAccountSwitchProviderMap } from '../../../shared/settings/automatic-account-switch-provider-map'
import { samePausedAccountIds } from '../../../shared/settings/paused-accounts'
import type { GlobalSettings } from '../../../shared/settings/global-settings-types'
import type { RuntimeStore } from '../../runtime/construction/runtime-store-contract'
import type { AntigravityAccountVault } from '../../antigravity/native-account-store'
import type { OrderedAccountProvider } from '../../../shared/agent-accounts/provider-account-order'
import type { AutomaticAccountSwitchSkipReason } from './automatic-switch-reason-text'

export type AccountSwitchSettings = ReturnType<RuntimeStore['getSettings']> &
  Pick<
    AutomaticAccountSwitchSettings,
    'automaticAccountSwitching' | 'accountCooldowns' | 'automaticAccountSwitchHandledCuts'
  > &
  Partial<Pick<GlobalSettings, 'httpProxyUrl' | 'httpProxyBypassRules' | 'pausedAccounts'>>

export type ManagedAccountLane = {
  provider: OrderedAccountProvider
  accounts: (
    settings: AccountSwitchSettings
  ) => readonly (ClaudeManagedAccount | CodexManagedAccount)[] | undefined
  hostId: (settings: AccountSwitchSettings) => string | null
}

export function sameAutomaticSwitchSettings(
  provider: AutomaticAccountSwitchProvider,
  before: AccountSwitchSettings,
  latest: AccountSwitchSettings,
  lane?: ManagedAccountLane
): boolean {
  if (before === latest) {
    return true
  }
  const shared =
    latest.automaticAccountSwitching === before.automaticAccountSwitching &&
    automaticAccountSwitchAfter(latest, provider) ===
      automaticAccountSwitchAfter(before, provider) &&
    latest.accountCooldowns?.[provider] === before.accountCooldowns?.[provider] &&
    latest.automaticAccountSwitchHandledCuts?.[provider] ===
      before.automaticAccountSwitchHandledCuts?.[provider] &&
    samePausedAccountIds(latest.pausedAccounts?.[provider], before.pausedAccounts?.[provider]) &&
    latest.agentDefaultEnv?.[provider] === before.agentDefaultEnv?.[provider] &&
    latest.httpProxyUrl === before.httpProxyUrl &&
    latest.httpProxyBypassRules === before.httpProxyBypassRules
  if (!shared || !lane) {
    return shared
  }
  return (
    lane.hostId(latest) === lane.hostId(before) &&
    lane.accounts(latest) === lane.accounts(before) &&
    latest.providerAccountOrder?.[lane.provider] === before.providerAccountOrder?.[lane.provider] &&
    (lane.provider !== 'codex' ||
      latest.codexShareHistoryAcrossAccounts === before.codexShareHistoryAcrossAccounts)
  )
}

export function recordHandledSwitchCuts(
  settings: Pick<AutomaticAccountSwitchSettings, 'automaticAccountSwitchHandledCuts'>,
  provider: AutomaticAccountSwitchProvider,
  handledCutIds: readonly string[]
): Pick<AutomaticAccountSwitchSettings, 'automaticAccountSwitchHandledCuts'> {
  const seen = readAutomaticAccountSwitchHandledCuts(settings, provider)
  return {
    automaticAccountSwitchHandledCuts: {
      ...settings.automaticAccountSwitchHandledCuts,
      [provider]: mergeAutomaticAccountSwitchHandledCuts(seen, handledCutIds)
    }
  }
}

export function restoreAutomaticSwitchStatePatch(
  latest: Pick<
    AutomaticAccountSwitchSettings,
    'accountCooldowns' | 'automaticAccountSwitchHandledCuts'
  >,
  before: Pick<
    AutomaticAccountSwitchSettings,
    'accountCooldowns' | 'automaticAccountSwitchHandledCuts'
  >,
  recorded: Pick<
    AutomaticAccountSwitchSettings,
    'accountCooldowns' | 'automaticAccountSwitchHandledCuts'
  >,
  provider: AutomaticAccountSwitchProvider
): Pick<
  AutomaticAccountSwitchSettings,
  'accountCooldowns' | 'automaticAccountSwitchHandledCuts'
> | null {
  if (
    latest.accountCooldowns?.[provider] !== recorded.accountCooldowns?.[provider] ||
    latest.automaticAccountSwitchHandledCuts?.[provider] !==
      recorded.automaticAccountSwitchHandledCuts?.[provider]
  ) {
    return null
  }
  return {
    accountCooldowns: restoreAutomaticAccountSwitchProviderMap(
      latest.accountCooldowns,
      provider,
      before.accountCooldowns?.[provider]
    ),
    automaticAccountSwitchHandledCuts: restoreAutomaticAccountSwitchProviderMap(
      latest.automaticAccountSwitchHandledCuts,
      provider,
      before.automaticAccountSwitchHandledCuts?.[provider]
    )
  }
}

export async function persistRejectedSwitchAccounts(
  rejected: readonly { id: string; signedOutAt: number }[] | undefined,
  markSignedOut: ((accountId: string, signedOutAt: number) => Promise<void> | void) | undefined
): Promise<void> {
  if (!rejected?.length || !markSignedOut) {
    return
  }
  for (const entry of rejected) {
    await markSignedOut(entry.id, entry.signedOutAt)
  }
}

export {
  automaticAccountSwitchOnwardMovedText,
  automaticAccountSwitchOnwardStoppedText,
  automaticAccountSwitchReasonText,
  otherHostAccountsSkipReason,
  pickAutomaticSwitchSkipReason,
  translateAutomaticSwitchText,
  type AutomaticAccountSwitchSkipReason
} from './automatic-switch-reason-text'

export function markAntigravityVaultAccountSignedOut(
  service: {
    runPromptFreeUsageOp: <T>(
      op: (deps: {
        store: {
          read: () => Promise<AntigravityAccountVault>
          write: (vault: AntigravityAccountVault) => Promise<void>
        }
        withVaultWrite?: <R>(op: () => Promise<R>) => Promise<R>
      }) => Promise<T>
    ) => Promise<T | undefined>
  },
  accountId: string,
  signedOutAt: number
): Promise<boolean | undefined> {
  return service.runPromptFreeUsageOp((d) =>
    (d.withVaultWrite ?? ((op: () => Promise<boolean>) => op()))(async () => {
      const latest = await d.store.read()
      const saved = latest.accounts.find((e) => e.id === accountId)
      if (!saved || saved.updatedAt > signedOutAt) {
        return false
      }
      if ((saved.signedOutAt ?? -1) < signedOutAt) {
        saved.signedOutAt = signedOutAt
        await d.store.write(latest)
      }
      return true
    })
  )
}

export function stopOnwardSwitchCuts<T>(
  settings: Pick<AutomaticAccountSwitchSettings, 'automaticAccountSwitchHandledCuts'>,
  provider: AutomaticAccountSwitchProvider,
  cuts: readonly T[],
  cutIdOf: (cut: T) => string,
  reason: AutomaticAccountSwitchSkipReason,
  onwardFrom: string | undefined,
  hop: number | undefined,
  saveState: (
    patch: Pick<AutomaticAccountSwitchSettings, 'automaticAccountSwitchHandledCuts'>
  ) => void,
  stopEntryOf?: (cut: T) => string
) {
  saveState(
    recordHandledSwitchCuts(
      settings,
      provider,
      cuts.map((c) => (stopEntryOf ? stopEntryOf(c) : `${cutIdOf(c)}:stop`))
    )
  )
  return {
    reasons: cuts.map((cut) => ({
      cut,
      reason,
      ...(onwardFrom ? { onwardFrom } : {}),
      ...(hop !== undefined ? { hop } : {})
    }))
  }
}
