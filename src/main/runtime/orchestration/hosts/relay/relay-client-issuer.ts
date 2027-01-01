import { runProcess } from '@orca/process-host'
import { X509Certificate } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import type { OrcaRuntimeService } from '../../../orca-runtime'
import {
  forgetIssuedRelayCert,
  getIssuedRelayCert,
  listIssuedRelayCerts,
  recordIssuedRelayCert
} from '../../db/hosts/host-relay-cert-store'
import { readHostLeaseStates } from '../host-lease-states'
import { relayUrlFor } from './relay-host-address'

type IssuerRuntime = Pick<OrcaRuntimeService, 'parts'> & {
  parts?: { orchestration?: { getFederationLeases?: () => unknown } }
}

export type RelayCertOutcome =
  | { ok: true; notAfter: string; renewed: boolean }
  | { ok: false; reason: string }

const SIGN_TIMEOUT_MS = 30_000
const CALL_TIMEOUT_MS = 15_000

/**
 * The signer command line. By default the root-owned helper runs through `sudo -n` (the CA key is
 * root-only on a VM coordinator). `ORCA_RELAY_CA_SIGN_SUDO=0` runs `ORCA_RELAY_CA_SIGN` directly:
 * for a coordinator whose helper is itself unprivileged and forwards to a signer that holds the key
 * (a container sidecar), where sudo does not exist. The argv after the program is the same either way.
 */
export function relayCaSignCommand(
  environmentId: string,
  days: number,
  env: NodeJS.ProcessEnv = process.env
): { program: string; args: string[] } {
  const helper = env.ORCA_RELAY_CA_SIGN ?? '/usr/local/sbin/orca-relay-ca-sign'
  const helperArgs = [environmentId, String(days)]
  return env.ORCA_RELAY_CA_SIGN_SUDO === '0'
    ? { program: helper, args: helperArgs }
    : { program: 'sudo', args: ['-n', helper, ...helperArgs] }
}

/** Days a host certificate lives (1-30, default 1): short, so a host that leaves loses it soon. */
function certDays(): number {
  const days = Number(process.env.ORCA_RELAY_CLIENT_CERT_DAYS ?? 1)
  return Number.isInteger(days) && days >= 1 && days <= 30 ? days : 1
}

/** Signs a host's request with the CA helper, which fixes subject, SAN and usage itself. */
async function signWithHelper(environmentId: string, csrPem: string): Promise<string> {
  const result = await runProcess({
    ...relayCaSignCommand(environmentId, certDays()),
    input: csrPem,
    timeoutMs: SIGN_TIMEOUT_MS,
    maxOutputBytes: 64 * 1024
  })
  if (result.code === 0 && result.stdout.includes('-----BEGIN CERTIFICATE-----')) {
    return result.stdout
  }
  const line = result.stderr
    .trim()
    .split('\n')
    .at(-1)
    ?.replace(/[^\x20-\x7e]/g, '')
    .slice(0, 160)
  const why = result.timedOut ? 'timed out' : line || 'no output'
  throw new Error(`The relay CA helper refused (exit ${result.code}): ${why}`)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/** Due when there is none for this pairing, or under a third of its lifetime is left. */
function renewalDue(
  issued: ReturnType<typeof getIssuedRelayCert>,
  fingerprint: string,
  now: number
): boolean {
  if (!issued || issued.peerFingerprint !== fingerprint) {
    return true
  }
  const start = Date.parse(issued.notBefore)
  const end = Date.parse(issued.notAfter)
  return !(end > now) || end - now < (end - start) / 3
}

/**
 * Makes sure a host holds a current relay client certificate (URI SAN orca-host:<environmentId>):
 * the host makes the key and the request, the coordinator's root-owned helper signs it, and the
 * host stores it with the relay's CA and address. Only for hosts with trust above none that have
 * not left; renewed when under a third of its life is left. Nothing secret crosses the wire.
 */
export function ensureRelayClientCert(
  runtime: IssuerRuntime,
  environmentId: string
): Promise<RelayCertOutcome> {
  // One exchange per host at a time; a second caller shares it.
  const running = inFlight.get(environmentId)
  if (running) {
    return running
  }
  const step = issueRelayClientCert(runtime, environmentId, Date.now()).finally(() =>
    inFlight.delete(environmentId)
  )
  inFlight.set(environmentId, step)
  return step
}

const inFlight = new Map<string, Promise<RelayCertOutcome>>()

async function issueRelayClientCert(
  runtime: IssuerRuntime,
  environmentId: string,
  now: number
): Promise<RelayCertOutcome> {
  const db = runtime.parts.orchestration.getOrchestrationDb()
  const server = await runtime.parts.orchestration.resolveOrchestrationWorkerServer(environmentId)
  // Every joined host gets an identity: the relay decides by its trust what it may use (§6.8).
  const lease = readHostLeaseStates(runtime).get(environmentId)
  if (lease === 'left' || lease === 'lost') {
    // Not renewed again: the short lifetime ends its access.
    forgetIssuedRelayCert(db, environmentId)
    return { ok: false, reason: `${server.name} is ${lease}.` }
  }
  const issued = getIssuedRelayCert(db, environmentId)
  if (!renewalDue(issued, server.peerFingerprint, now)) {
    return { ok: true, notAfter: issued!.notAfter, renewed: false }
  }
  const caPath = process.env.ORCA_MODEL_RELAY_CA
  const relayUrl = await relayUrlFor(
    db,
    environmentId,
    server.peerFingerprint,
    server.peerFingerprint
  )
  if (!caPath || !relayUrl) {
    return { ok: false, reason: 'The model relay is not configured on this coordinator.' }
  }
  if (!relayUrl.startsWith('https://')) {
    return {
      ok: false,
      reason: 'The model relay serves no TLS yet; hosts get no certificate for it.'
    }
  }
  const pinned = { expectedEnvironmentPairingRevision: server.pairingRevision }
  const request = await runtime.parts.orchestration.callOrchestrationWorkerServer(
    environmentId,
    'relayClient.csr',
    {},
    CALL_TIMEOUT_MS,
    undefined,
    pinned
  )
  const csrPem = isRecord(request) && typeof request.csrPem === 'string' ? request.csrPem : null
  if (!csrPem) {
    return { ok: false, reason: `${server.name} made no certificate request (an older Orca?).` }
  }
  const certPem = await signWithHelper(environmentId, csrPem)
  const caPem = await readFile(caPath, 'utf8')
  await runtime.parts.orchestration.callOrchestrationWorkerServer(
    environmentId,
    'relayClient.certPut',
    { certPem, caPem, relayUrl },
    CALL_TIMEOUT_MS,
    undefined,
    pinned
  )
  const cert = new X509Certificate(certPem)
  recordIssuedRelayCert(db, {
    environmentId,
    peerFingerprint: server.peerFingerprint,
    notBefore: new Date(cert.validFrom).toISOString(),
    notAfter: new Date(cert.validTo).toISOString(),
    relayUrl
  })
  armRelayCertRenewal(runtime)
  return { ok: true, notAfter: new Date(cert.validTo).toISOString(), renewed: true }
}

let renewalTimer: ReturnType<typeof setTimeout> | null = null
const RENEW_MIN_MS = 60_000
const RETRY_AFTER_FAILURE_MS = 15 * 60_000
// When renewing a host last failed: it is not tried again sooner than the retry delay.
const failedAt = new Map<string, number>()

/** When a record is next due: a third of its life before the end, or a while after a failure. */
function dueAt(cert: ReturnType<typeof listIssuedRelayCerts>[number]): number {
  const start = Date.parse(cert.notBefore)
  const end = Date.parse(cert.notAfter)
  const third = end - (end - start) / 3
  const failed = failedAt.get(cert.environmentId)
  return failed === undefined ? third : Math.max(third, failed + RETRY_AFTER_FAILURE_MS)
}

/**
 * Renews one record if its host is still paired under the same pairing and seen live; a host gone
 * or re-paired loses its record (nothing renews it again), and an expired one is left to the next
 * grant.
 */
async function renewOne(
  runtime: IssuerRuntime,
  cert: ReturnType<typeof listIssuedRelayCerts>[number]
): Promise<void> {
  const db = runtime.parts.orchestration.getOrchestrationDb()
  const server = await runtime.parts.orchestration
    .resolveOrchestrationWorkerServer(cert.environmentId)
    .catch(() => null)
  if (!server || server.peerFingerprint !== cert.peerFingerprint) {
    forgetIssuedRelayCert(db, cert.environmentId)
    return
  }
  if (Date.parse(cert.notAfter) <= Date.now()) {
    forgetIssuedRelayCert(db, cert.environmentId)
    return
  }
  if (readHostLeaseStates(runtime).get(cert.environmentId) !== 'live') {
    failedAt.set(cert.environmentId, Date.now())
    return
  }
  const outcome = await ensureRelayClientCert(runtime, cert.environmentId).catch(
    (error: unknown) => ({ ok: false as const, reason: String(error) })
  )
  if (outcome.ok) {
    failedAt.delete(cert.environmentId)
  } else {
    failedAt.set(cert.environmentId, Date.now())
    console.warn(`[orchestration] Relay certificate renewal for ${server.name}: ${outcome.reason}`)
  }
}

/**
 * Renews issued certificates when a third of their life is left, so a host's agents keep reaching
 * the relay between grants. One timer for the earliest due record; it stops when none is left.
 */
export function armRelayCertRenewal(runtime: IssuerRuntime): void {
  if (renewalTimer) {
    return
  }
  const issued = listIssuedRelayCerts(runtime.parts.orchestration.getOrchestrationDb())
  if (issued.length === 0) {
    return
  }
  const due = Math.min(...issued.map(dueAt))
  renewalTimer = setTimeout(
    () => {
      renewalTimer = null
      const now = Date.now()
      void Promise.all(
        listIssuedRelayCerts(runtime.parts.orchestration.getOrchestrationDb())
          .filter((cert) => dueAt(cert) <= now)
          .map((cert) => renewOne(runtime, cert))
      ).finally(() => armRelayCertRenewal(runtime))
    },
    Math.max(RENEW_MIN_MS, due - Date.now())
  )
  renewalTimer.unref?.()
}
