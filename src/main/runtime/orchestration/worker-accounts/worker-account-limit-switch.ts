import { createHash } from 'node:crypto'
import { readClaudeWorkerToken } from '../../../claude-accounts/worker-tokens/claude-worker-token-store'
import { WORKER_ACCOUNT_SPREAD } from '../../../../shared/orchestration/worker-accounts/worker-account-grant'
import type { OrcaRuntimeService } from '../../orca-runtime'
import type { OrchestrationDb } from '../db/orchestration-db'
import { getRemoteRunLink } from '../db/remote-owned/remote-run-links'
import { callRemoteOwnedServer } from '../federation/remote-owned/remote-owned-calls'
import { workerAccountCandidates } from './worker-account-candidates'
import { pickWorkerAccount } from './worker-account-pick'

type LimitReport = { dispatchId: string; accountId: string; resetsAt: number | null }

const SWITCH_TIMEOUT_MS = 60_000
// One switch per report, however often its item is pulled again.
const handled = new Set<string>()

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
  return value && typeof value === 'object' ? (value as Record<string, unknown>)[key] : undefined
}

/** A worker's usage-limit report on a Claude account its coordinator handed it; null for anything else. */
export function readClaudeLimitReport(itemPayload: string): LimitReport | null {
  const item = parseJson(itemPayload)
  const facts = parseJson(field(field(item, 'message'), 'payload'))
  const dispatchId = field(item, 'dispatchId') ?? field(facts, 'dispatchId')
  const account = field(facts, 'account')
  const accountId = field(account, 'accountId')
  const resetsAt = Date.parse(String(field(facts, 'resetsAt') ?? ''))
  if (
    field(facts, 'failureKind') !== 'usageLimitReached' ||
    field(account, 'agent') !== 'claude' ||
    typeof dispatchId !== 'string' ||
    typeof accountId !== 'string'
  ) {
    return null
  }
  return { dispatchId, accountId, resetsAt: Number.isNaN(resetsAt) ? null : resetsAt }
}

/**
 * The coordinator's answer to a worker that hit its usage limit: another saved account with usage
 * left, by this computer's own readings, takes over the worker, which resumes its conversation and
 * redoes the cut turn once. With none left the worker stays as it is and goes on at the reset.
 */
export async function switchAccountAfterUsageLimit(
  runtime: OrcaRuntimeService,
  db: OrchestrationDb,
  item: { conversationId: string; messageId: string; payload: string }
): Promise<boolean> {
  const report = readClaudeLimitReport(item.payload)
  const link = report ? getRemoteRunLink(db, item.conversationId) : undefined
  const key = `${item.conversationId}\n${item.messageId}`
  if (!report || !link || link.state !== 'open' || handled.has(key)) {
    return false
  }
  handled.add(key)
  const candidates = workerAccountCandidates(
    await runtime.getAccountsSnapshot(),
    'claude',
    () => false
  )
  const limited = candidates.map((candidate) =>
    candidate.accountId === report.accountId
      ? { ...candidate, exhaustedUntil: report.resetsAt }
      : candidate
  )
  const pick = pickWorkerAccount(WORKER_ACCOUNT_SPREAD, limited)
  // Every account is used up (the pick is a wait), or it is the same one: the reset continues it.
  if (
    pick.kind !== 'account' ||
    pick.exhaustedUntil !== undefined ||
    pick.accountId === report.accountId
  ) {
    return false
  }
  const token = await readClaudeWorkerToken(pick.accountId)
  if (!token) {
    return false
  }
  const grantId = `grant-${createHash('sha256').update(`switch\n${key}`).digest('hex').slice(0, 32)}`
  await callRemoteOwnedServer(runtime, link, {
    method: 'orchestration.workerAccountSwitch',
    params: {
      dispatchId: report.dispatchId,
      grant: {
        grantId,
        agent: 'claude',
        accountId: pick.accountId,
        credential: { kind: 'claude-setup-token', token }
      }
    },
    timeoutMs: SWITCH_TIMEOUT_MS,
    whileLink: ['open']
  })
  return true
}
