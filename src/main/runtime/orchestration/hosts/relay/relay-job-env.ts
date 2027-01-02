import type { OrcaRuntimeService } from '../../../orca-runtime'
import { relayGitCheckoutFor } from './relay-git-mapping'
import { onHostJobEnded } from '../host-job-watch'

/** Fetch-only relay tokens for command jobs, from the relay's owner (accounts). */
export type JobRelayTokens = {
  issue(request: {
    environmentId: string
    peerFingerprint: string
    jobId: string
    /** This coordinator's checkout the job's repo is linked to; null: npm only. */
    repo: string | null
  }): Promise<{ token: string; relayUrl: string } | { refused: string }>
  revoke(jobId: string): void
}

let tokens: JobRelayTokens | null = null

/** Installed by the relay side; each job's token is revoked when the job settles. */
export function installJobRelayTokens(next: JobRelayTokens | null): void {
  tokens = next
  onHostJobEnded(next ? (jobId) => next.revoke(jobId) : null)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

// The host's loopback forwarder: the only place a job's Authorization header may go.
const FORWARDER_BASE = /^http:\/\/127\.0\.0\.1:\d{1,5}$/

function hostToolConfig(
  answer: unknown
): { gitConfig: [string, string][]; npmrcPath: string; forwarderBase: string } | null {
  if (
    !isRecord(answer) ||
    !Array.isArray(answer.gitConfig) ||
    typeof answer.npmrcPath !== 'string' ||
    typeof answer.forwarderBase !== 'string' ||
    !FORWARDER_BASE.test(answer.forwarderBase)
  ) {
    return null
  }
  const gitConfig = answer.gitConfig.flatMap((entry: unknown): [string, string][] =>
    Array.isArray(entry) && typeof entry[0] === 'string' && typeof entry[1] === 'string'
      ? [[entry[0], entry[1]]]
      : []
  )
  return { gitConfig, npmrcPath: answer.npmrcPath, forwarderBase: answer.forwarderBase }
}

/**
 * The environment a command job's terminal gets on a relay host: its own fetch-only token, the
 * host's rewrite rules plus the token as git's Authorization header for the forwarder only, and
 * the host's npm config. Null when the relay gives jobs nothing (no issuer, no relay identity on
 * the host, or refused); the job then runs without network through the coordinator.
 */
export async function jobRelayEnv(
  runtime: Pick<OrcaRuntimeService, 'parts'>,
  job: {
    jobId: string
    environmentId: string
    peerFingerprint: string | null
    hostRepo: string | null
  }
): Promise<Record<string, string> | null> {
  if (!tokens || job.peerFingerprint === null) {
    return null
  }
  const config = hostToolConfig(
    await runtime.parts.orchestration
      .callOrchestrationWorkerServer(job.environmentId, 'relayClient.toolConfig', {}, 10_000)
      .catch(() => null)
  )
  if (!config) {
    return null
  }
  const repo = job.hostRepo
    ? relayGitCheckoutFor(
        runtime.parts.orchestration.getOrchestrationDb(),
        job.environmentId,
        job.hostRepo
      )
    : null
  const issued = await tokens.issue({
    environmentId: job.environmentId,
    peerFingerprint: job.peerFingerprint,
    jobId: job.jobId,
    repo
  })
  if ('refused' in issued) {
    return null
  }
  const entries: [string, string][] = [
    ...config.gitConfig,
    // The host's own forwarder address, so the header goes nowhere else.
    [`http.${config.forwarderBase}/.extraHeader`, `Authorization: Bearer ${issued.token}`]
  ]
  const env: Record<string, string> = {
    ORCA_MODEL_RELAY_TOKEN: issued.token,
    NPM_CONFIG_USERCONFIG: config.npmrcPath,
    GIT_CONFIG_COUNT: String(entries.length)
  }
  entries.forEach(([key, value], index) => {
    env[`GIT_CONFIG_KEY_${index}`] = key
    env[`GIT_CONFIG_VALUE_${index}`] = value
  })
  return env
}
