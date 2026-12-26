import { createHash } from 'node:crypto'
import {
  formatOrcaSessionAddress,
  isOrcaSessionId,
  type OrcaSessionId
} from '../../shared/agent-session/identity/orca-session-address'
import type { OrchestrationSessionCaller } from '../runtime/orchestration/addressing/orchestration-caller-identity'

/** Orca itself coordinates a flow run: one made-up session per run owns its Run, so the run's
 *  workers are exactly that session's workers and their mail parks in an inbox nobody reads. */
const FLOW_SESSION_PREFIX = 'aflow_'

export function flowSessionId(flowRunId: string): OrcaSessionId {
  const digest = createHash('sha256').update(`flow-run\n${flowRunId}`).digest('hex').slice(0, 32)
  const id = `${FLOW_SESSION_PREFIX}${digest}`
  if (!isOrcaSessionId(id)) {
    throw new Error(`Not an Orca session id: ${id}`)
  }
  return id
}

export function flowCaller(
  sessionId: OrcaSessionId,
  workspaceId: string
): OrchestrationSessionCaller {
  return Object.freeze({
    address: formatOrcaSessionAddress(sessionId),
    terminalHandle: null,
    paneKey: null,
    orcaSessionId: sessionId,
    sessionId,
    workspaceId
  })
}
