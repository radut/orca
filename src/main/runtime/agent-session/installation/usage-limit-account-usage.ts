import type { AgentSessionRecord } from '../../../../shared/agent-session/lifecycle/agent-session-record'
import { agentSessionAccountHomePath } from '../../../../shared/agent-session/lifecycle/accounts/agent-session-account-home'
import { realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { normalizeRuntimePathForComparison } from '../../../../shared/file-access/cross-platform-path'
import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
import { nativeChatShellEnvironmentPolicy } from '../../../../shared/native-chat/settings/native-chat-shell-environment'
import { createStructuredAgentEnvironmentResolvers } from '../environment/structured-agent-shell-environment'
import { CLAUDE_NON_SUBSCRIPTION_ENV } from '../../../claude/structured/lifecycle/claude-structured-acquisition-message'
import { linkedLoginSelection } from '../../../agent-logins/agent-login-selection-route'
import {
  linkedChatAccount,
  noteLinkedChatUsageLimit
} from '../../../agent-logins/agent-login-chat-account'
import {
  agentLoginWitness,
  getAgentLoginSlots,
  subscribeAgentLoginSwitches
} from '../../../agent-logins/agent-login-slot-registry'
import type { RateLimitService } from '../../../rate-limits/service/rate-limit-service'
import { agyUsageLimitAccounts } from '../../../antigravity/agy-usage-limit-accounts'
import { restartIdleAgyChats } from '../../rpc/methods/accounts/antigravity-chat-backend'
import type { StructuredAgentSessionHostDeps } from '../../../native-chat/agent-session-wire/host/structured-agent-session-host-types'

type AccountUsageReader = NonNullable<
  NonNullable<StructuredAgentSessionHostDeps['usageLimitAutoContinue']>['accountUsage']
>

/** Orca's managed account behind a reading; a different login in the same home changes it. Null
 *  for System Default, where nothing on main names the login a reading saw. */
function readingIdentity(
  provider: 'claude' | 'codex',
  reading: { home: string; provenance: string },
  settings: Partial<Pick<GlobalSettings, 'claudeManagedAccounts' | 'codexManagedAccounts'>>
): string | null {
  if (provider === 'claude') {
    const id = /^profile:([^:]+)$/.exec(reading.provenance)?.[1]
    const account = (settings.claudeManagedAccounts ?? []).find((candidate) => candidate.id === id)
    return account ? JSON.stringify([account.id, account.email, account.organizationUuid]) : null
  }
  const home = normalizeRuntimePathForComparison(reading.home)
  const account = (settings.codexManagedAccounts ?? []).find(
    (candidate) =>
      (candidate.managedHomeRuntime ?? 'host') === 'host' &&
      normalizeRuntimePathForComparison(candidate.managedHomePath) === home
  )
  return account ? JSON.stringify([account.id, account.email, account.providerAccountId]) : null
}

/** One comparable spelling per folder: `~`, dot segments and symlinks (`/var` → `/private/var`)
 *  name the same home. Comparison only; credential reads keep the raw spelling. Read afresh on
 *  each call, which the sweep makes once per account per pass, so a retargeted link is followed. */
async function canonicalHome(raw: string): Promise<string> {
  const expanded = /^~(?=$|[\\/])/.test(raw) ? join(homedir(), raw.slice(1)) : raw
  const absolute = resolve(expanded)
  return normalizeRuntimePathForComparison((await realpath(absolute).catch(() => null)) ?? absolute)
}

type AccountSettings = Partial<
  Pick<
    GlobalSettings,
    | 'claudeManagedAccounts'
    | 'codexManagedAccounts'
    | 'nativeChatInheritShellEnvironment'
    | 'nativeChatShellEnvironmentVariables'
    | 'agentDefaultEnv'
    | 'httpProxyUrl'
    | 'httpProxyBypassRules'
  >
>

/** A source replaced, never mutated, when it changes; its identity is its version. */
type WitnessedSource =
  | AccountSettings
  | NonNullable<ReturnType<RateLimitService['usageReadingAccount']>>

export type UsageLimitAccountSourceDeps = {
  rateLimits: () => Pick<
    RateLimitService,
    'usageReadingAccount' | 'usageReading' | 'requestUsageReading'
  > | null
  /** Replaced, never mutated, on every write, so its identity names the settings it holds. */
  settings: () => AccountSettings
  /** The cached login-shell capture launches start from; never starts a shell. */
  shellEnvironment: () => Promise<NodeJS.ProcessEnv>
  /** Moves whenever that capture is replaced. */
  shellEnvironmentRevision: () => number
  /** The user's and the host account's Claude overlay, as a launch lays it over the base. */
  claudeLaunchEnv: (settings: AccountSettings) => Record<string, string>
  processEnvironment?: NodeJS.ProcessEnv
}

/** The account a chat would launch on and its polled usage, with a synchronous witness of every
 *  source that decides it: the settings snapshot, the cached shell capture, and the reading's
 *  source. An attribution counts only while the witness it was computed under still holds. */
export function usageLimitAccountSources(deps: UsageLimitAccountSourceDeps): {
  accountWitness: (provider: string) => string
  accountUsage: AccountUsageReader
} {
  const ids = new WeakMap<WitnessedSource, number>()
  let nextId = 0
  const idOf = (source: WitnessedSource | null | undefined): number => {
    if (!source) {
      return 0
    }
    let id = ids.get(source)
    if (id === undefined) {
      id = ++nextId
      ids.set(source, id)
    }
    return id
  }
  const readingSource = (provider: string) =>
    provider === 'claude' || provider === 'codex'
      ? deps.rateLimits()?.usageReadingAccount(provider)
      : null
  return {
    accountWitness: (provider) =>
      `${idOf(deps.settings())}:${deps.shellEnvironmentRevision()}:${idOf(readingSource(provider))}`,
    accountUsage: async (provider, accountHome) => {
      const path = agentSessionAccountHomePath(accountHome)
      const service = deps.rateLimits()
      if ((provider !== 'claude' && provider !== 'codex') || !path || !service) {
        return undefined
      }
      const settings = deps.settings()
      const reading = service.usageReadingAccount(provider)
      const home = await canonicalHome(path)
      if (provider === 'claude') {
        // Billing follows the env a launch computes now, through the launch's own composition.
        const environment = createStructuredAgentEnvironmentResolvers({
          prewarm: false,
          resolveEnvironment: deps.shellEnvironment,
          resolveShellEnvironmentPolicy: () => nativeChatShellEnvironmentPolicy(settings),
          resolveAgentLaunchEnv: () => deps.claudeLaunchEnv(settings),
          ...(deps.processEnvironment ? { processEnvironment: deps.processEnvironment } : {})
        })
        const env = await environment.resolveAgentEnvironment('claude')
        if (CLAUDE_NON_SUBSCRIPTION_ENV.some((name) => env[name]?.trim())) {
          return { scope: JSON.stringify([home, 'non-subscription']) }
        }
      }
      const linked = linkedLoginSelection(provider)
      const scope = JSON.stringify([home, 'subscription', linked?.accountId])
      if (linked) {
        const read = () => {
          if (linkedLoginSelection(provider)?.accountId !== linked.accountId) {
            return null
          }
          const result = service.usageReading(provider)
          const owner = result?.usageMetadata?.readingAccount
          return owner?.runtime === 'host' && owner.accountId === linked.accountId ? result : null
        }
        return {
          scope,
          account: {
            key: JSON.stringify([home, linked.accountId]),
            read,
            refresh: (notWithinMs) =>
              service.requestUsageReading(
                provider,
                notWithinMs === undefined ? {} : { notWithinMs }
              )
          }
        }
      }
      if (!reading) {
        // No reading has said where it was taken yet (a headless start polls nothing on its own).
        return {
          scope,
          bootstrap: (notWithinMs) =>
            service.requestUsageReading(provider, notWithinMs === undefined ? {} : { notWithinMs })
        }
      }
      if ((await canonicalHome(reading.home)) !== home) {
        return { scope }
      }
      const identity = readingIdentity(provider, reading, settings)
      return {
        scope,
        account: {
          key: JSON.stringify([home, identity]),
          // Only while the reading still comes from the source this attribution saw.
          read: () =>
            service.usageReadingAccount(provider) === reading
              ? service.usageReading(provider)
              : null,
          refresh: (notWithinMs) =>
            service.requestUsageReading(provider, notWithinMs === undefined ? {} : { notWithinMs })
        }
      }
    }
  }
}
/** agy's saved accounts and sign-in methods share one home, so a hold reads which one starts now;
 *  a converted agent's login link moving makes holds attribute again too. */
export function withSavedAccounts(
  sources: ReturnType<typeof usageLimitAccountSources>,
  readAntigravityChatAuth: () => unknown
) {
  const { witness, subscribeAccounts, ...accounts } = agyUsageLimitAccounts(
    readAntigravityChatAuth,
    { onDirectLoginChanged: () => restartIdleAgyChats({ runtime: 'host' }) }
  )
  return {
    ...sources,
    ...accounts,
    launchAccountId: (record: AgentSessionRecord) =>
      linkedChatAccount(record)?.accountId ?? accounts.launchAccountId(record),
    noteUsageLimit: async (
      record: AgentSessionRecord | null | undefined,
      id: string | undefined,
      limited: { resetsAt?: number; turnEndedAt?: number }
    ) => {
      if (record && id) {
        await noteLinkedChatUsageLimit(
          getAgentLoginSlots(),
          record,
          id,
          limited.resetsAt,
          limited.turnEndedAt
        )
      }
    },
    subscribeAccounts: (changed: () => void) => {
      const stops = [subscribeAccounts(changed), subscribeAgentLoginSwitches(changed)]
      return () => stops.forEach((stop) => stop())
    },
    accountWitness: (provider: string) =>
      sources.accountWitness(provider) + witness(provider) + agentLoginWitness(provider)
  }
}
