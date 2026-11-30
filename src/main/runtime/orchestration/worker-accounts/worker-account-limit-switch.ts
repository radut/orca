import { createHash } from 'node:crypto'
import { readClaudeWorkerToken } from '../../../claude-accounts/worker-tokens/claude-worker-token-store'
import { WORKER_ACCOUNT_SPREAD } from '../../../../shared/orchestration/worker-accounts/worker-account-grant'
import type { OrcaRuntimeService } from '../../orca-runtime'
import type { OrchestrationDb } from '../db/orchestration-db'
import { getRemoteRunLink } from '../db/remote-owned/remote-run-links'
import { callRemoteOwnedServer } from '../federation/remote-owned/remote-owned-calls'
import { noteAccountExhausted, workerAccountCandidates } from './worker-account-candidates'
import { grantIdFor } from './worker-account-grant-send'
import { currentWorkerAccountHandout, recordWorkerAccountHandout } from './worker-account-handouts'
import { pickWorkerAccount } from './worker-account-pick'
import { hostTakesWorkerLogins } from './worker-account-trust'

type LimitReport = {
  dispatchId: string
  accountId: string
  resetsAt: number | null
  restGeneration: number
}
type SwitchItem = {
  conversationId: string
  messageId: string
  dispatchId?: string
  payload: string
}

const SWITCH_TIMEOUT_MS = 60_000
// A worker moved this recently is not moved again by a second report of the same limit.
const SWITCH_COOLDOWN_MS = 5 * 60_000
const RETRY_DELAYS_MS = [30_000, 120_000]
const RETRIED_STATES = new Set(['busy', 'stop_failed', 'failed'])
const inFlight = new Set<string>()

function parseJson(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value
  }
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

function field(value: unknown, key: string): unknown {
  return value && typeof value === 'object' ? Reflect.get(value, key) : undefined
}

/** A usage-limit report on a Claude account; the Dispatch comes from the item, never its text. */
export function readClaudeLimitReport(item: SwitchItem): LimitReport | null {
  const mail = parseJson(item.payload)
  const facts = parseJson(field(field(mail, 'message'), 'payload'))
  const dispatchId = item.dispatchId ?? field(mail, 'dispatchId')
  const account = field(facts, 'account')
  const accountId = field(account, 'accountId')
  const resetsAt = Date.parse(String(field(facts, 'resetsAt') ?? ''))
  const restGeneration = field(facts, 'restGeneration')
  if (
    field(facts, 'failureKind') !== 'usageLimitReached' ||
    field(account, 'agent') !== 'claude' ||
    typeof dispatchId !== 'string' ||
    typeof accountId !== 'string' ||
    typeof restGeneration !== 'number'
  ) {
    return null
  }
  return {
    dispatchId,
    accountId,
    restGeneration,
    resetsAt: Number.isNaN(resetsAt) ? null : resetsAt
  }
}

/** The best other account with usage left that has a worker login; null when there is none. */
async function nextAccount(
  runtime: OrcaRuntimeService,
  limitedAccountId: string
): Promise<{ accountId: string; token: string } | null> {
  const candidates = workerAccountCandidates(
    await runtime.getAccountsSnapshot(),
    'claude',
    () => false
  )
  const tokens = new Map<string, string>()
  for (const candidate of candidates) {
    const token =
      candidate.accountId === limitedAccountId
        ? null
        : await readClaudeWorkerToken(candidate.accountId)
    if (token) {
      tokens.set(candidate.accountId, token)
    }
  }
  // Only accounts the owner allowed for workers (a saved worker login) take part in the ranking.
  const pick = pickWorkerAccount(
    WORKER_ACCOUNT_SPREAD,
    candidates.filter((candidate) => tokens.has(candidate.accountId))
  )
  // A pick that waits on a reset is no better than staying: the reset continues the worker.
  if (pick.kind !== 'account' || pick.exhaustedUntil !== undefined) {
    return null
  }
  return { accountId: pick.accountId, token: tokens.get(pick.accountId)! }
}

/**
 * The coordinator's answer to a worker it gave a login that hit its usage limit: the worker moves to
 * another account with usage left, by this computer's own readings, resumes its conversation and
 * redoes the cut turn once. Believed only where this Orca's own handout record matches the report;
 * with no account left the worker stays and goes on at the reset.
 */
export async function switchAccountAfterUsageLimit(
  runtime: OrcaRuntimeService,
  db: OrchestrationDb,
  item: SwitchItem,
  attempt = 0
): Promise<string> {
  const report = readClaudeLimitReport(item)
  const link = report ? getRemoteRunLink(db, item.conversationId) : undefined
  if (!report || !link || link.state !== 'open') {
    return 'not_a_limit'
  }
  if (!hostTakesWorkerLogins(link.environment_id, link.peer_fingerprint)) {
    return 'host_not_trusted'
  }
  const handout = currentWorkerAccountHandout(
    db,
    item.conversationId,
    report.dispatchId,
    grantIdFor
  )
  if (!handout || handout.account_id !== report.accountId) {
    return 'not_ours'
  }
  noteAccountExhausted(report.accountId, report.resetsAt)
  if (handout.dispatch_id && Date.now() - handout.created_at < SWITCH_COOLDOWN_MS) {
    return 'cooldown'
  }
  if (inFlight.has(report.dispatchId)) {
    return 'busy'
  }
  const next = await nextAccount(runtime, report.accountId)
  if (!next) {
    return 'none_left'
  }
  inFlight.add(report.dispatchId)
  let state: string
  try {
    const key = `${item.conversationId}\n${item.messageId}`
    const grantId = `grant-${createHash('sha256').update(`switch\n${key}`).digest('hex').slice(0, 32)}`
    const answer = await callRemoteOwnedServer(runtime, link, {
      method: 'orchestration.workerAccountSwitch',
      params: {
        dispatchId: report.dispatchId,
        expectedGrantId: handout.grant_id,
        expectedRestGeneration: report.restGeneration,
        grant: {
          grantId,
          agent: 'claude',
          accountId: next.accountId,
          credential: { kind: 'claude-setup-token', token: next.token }
        }
      },
      timeoutMs: SWITCH_TIMEOUT_MS,
      whileLink: ['open']
    }).catch(() => ({ state: 'failed' }))
    state = String(field(answer, 'state') ?? 'failed')
    if (state === 'switched') {
      recordWorkerAccountHandout(db, {
        grant_id: grantId,
        conversation_id: item.conversationId,
        account_id: next.accountId,
        dispatch_id: report.dispatchId
      })
    }
  } finally {
    inFlight.delete(report.dispatchId)
  }
  const delay = RETRY_DELAYS_MS[attempt]
  if (RETRIED_STATES.has(state) && delay !== undefined) {
    setTimeout(() => {
      void switchAccountAfterUsageLimit(runtime, db, item, attempt + 1).catch(() => undefined)
    }, delay).unref()
  }
  return state
}
