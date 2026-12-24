import {
  parseBooleanValue,
  parseIdListValue,
  parseIntegerInRange,
  readCaseInsensitiveKey
} from './orca-managed-policy-values'
import { parseManagedRuntimePolicy, type ManagedRuntimePolicy } from './orca-managed-runtime-policy'

export type { ManagedRuntimePolicy } from './orca-managed-runtime-policy'

export const DEFAULT_MANAGED_OFFLINE_GRACE_HOURS = 72
export const MAX_MANAGED_OFFLINE_GRACE_HOURS = 720

export type OrcaManagedPolicySource =
  | 'macos-mdm'
  | 'windows-registry'
  | 'linux-etc'
  | 'dev-override'

export type OrcaManagedPolicy = {
  requireSignIn: boolean
  allowedOrgIds?: string[]
  ssoDomainHint?: string
  offlineGraceHours: number
  disableTelemetry?: boolean
  runtime?: ManagedRuntimePolicy
  source: OrcaManagedPolicySource
} & OrcaManagedFeatureSwitches

/** Admin-only switches that turn a feature off on this device; absent means allowed. */
export const ORCA_MANAGED_FEATURE_SWITCHES = [
  'disableRemotePairing',
  'disableRelay',
  'disableArtifactPublishing'
] as const

export type OrcaManagedFeatureSwitch = (typeof ORCA_MANAGED_FEATURE_SWITCHES)[number]

export type OrcaManagedFeatureSwitches = Partial<Record<OrcaManagedFeatureSwitch, true>>

export type OrcaManagedPolicyLoadState =
  | { status: 'none' }
  | { status: 'active'; policy: OrcaManagedPolicy }
  | {
      status: 'invalid'
      source: OrcaManagedPolicySource
      /** English; RPC refusals and logs embed it as is. */
      error: string
      /** Set for policy-value errors, so the UI can translate them; absent for read failures. */
      errorCode?: OrcaManagedPolicyErrorCode
    }

export type OrcaManagedPolicyErrorCode =
  | 'not-object'
  | 'invalid-require-sign-in'
  | 'invalid-allowed-org-ids'
  | 'invalid-sso-domain-hint'
  | 'invalid-offline-grace-hours'
  | 'invalid-disable-telemetry'
  | 'invalid-feature-switch'
  | 'allowed-org-ids-without-sign-in'

export type OrcaManagedAuthGateReason =
  | 'sign-in-required'
  | 'org-switch-required'
  | 'org-mismatch'
  | 'offline-grace-expired'
  | 'policy-invalid'

export type OrcaManagedAuthGateState = {
  managed: true
  blocked: boolean
  reason?: OrcaManagedAuthGateReason
  allowedOrgIds?: string[]
  suggestedOrgId?: string
  ssoDomainHint?: string
  offlineGraceHours: number
  source: OrcaManagedPolicySource
  error?: string
  errorCode?: OrcaManagedPolicyErrorCode
}

const ORG_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/
const SSO_DOMAIN_HINT_PATTERN =
  /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/

function parseOrgIdsValue(value: unknown): string[] | null {
  return parseIdListValue(value, ORG_ID_PATTERN)
}

function parseOfflineGraceHours(value: unknown): number | null {
  return parseIntegerInRange(value, 1, MAX_MANAGED_OFFLINE_GRACE_HOURS)
}

export function parseRawManagedPolicy(
  raw: unknown,
  source: OrcaManagedPolicySource
): OrcaManagedPolicyLoadState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      status: 'invalid',
      source,
      error: 'Managed policy must be a JSON object or dictionary.',
      errorCode: 'not-object'
    }
  }
  const entries = Object.entries(raw)

  const requireEntry = readCaseInsensitiveKey(entries, 'requireSignIn')
  let requireSignIn: boolean | undefined
  if (requireEntry.found && requireEntry.value !== undefined && requireEntry.value !== null) {
    const parsed = parseBooleanValue(requireEntry.value)
    if (parsed === null) {
      return {
        status: 'invalid',
        source,
        error: 'Invalid requireSignIn value in managed policy.',
        errorCode: 'invalid-require-sign-in'
      }
    }
    requireSignIn = parsed
  }

  const orgsEntry = readCaseInsensitiveKey(entries, 'allowedOrgIds')
  let allowedOrgIds: string[] | undefined
  if (orgsEntry.found && orgsEntry.value !== undefined && orgsEntry.value !== null) {
    const parsed = parseOrgIdsValue(orgsEntry.value)
    if (parsed === null) {
      return {
        status: 'invalid',
        source,
        error: 'Invalid allowedOrgIds value in managed policy.',
        errorCode: 'invalid-allowed-org-ids'
      }
    }
    if (parsed.length > 0) {
      allowedOrgIds = parsed
    }
  }

  const domainEntry = readCaseInsensitiveKey(entries, 'ssoDomainHint')
  let ssoDomainHint: string | undefined
  if (domainEntry.found && domainEntry.value !== undefined && domainEntry.value !== null) {
    if (typeof domainEntry.value !== 'string') {
      return {
        status: 'invalid',
        source,
        error: 'Invalid ssoDomainHint value in managed policy.',
        errorCode: 'invalid-sso-domain-hint'
      }
    }
    const trimmed = domainEntry.value.trim().toLowerCase()
    if (trimmed.length > 0) {
      if (trimmed.length > 253 || !SSO_DOMAIN_HINT_PATTERN.test(trimmed)) {
        return {
          status: 'invalid',
          source,
          error: 'Invalid ssoDomainHint value in managed policy.',
          errorCode: 'invalid-sso-domain-hint'
        }
      }
      ssoDomainHint = trimmed
    }
  }

  const graceEntry = readCaseInsensitiveKey(entries, 'offlineGraceHours')
  let offlineGraceHours = DEFAULT_MANAGED_OFFLINE_GRACE_HOURS
  if (graceEntry.found && graceEntry.value !== undefined && graceEntry.value !== null) {
    const parsed = parseOfflineGraceHours(graceEntry.value)
    if (parsed === null) {
      return {
        status: 'invalid',
        source,
        error: `offlineGraceHours must be an integer between 1 and ${MAX_MANAGED_OFFLINE_GRACE_HOURS}.`,
        errorCode: 'invalid-offline-grace-hours'
      }
    }
    offlineGraceHours = parsed
  }

  const telemetryEntry = readCaseInsensitiveKey(entries, 'disableTelemetry')
  let disableTelemetry: boolean | undefined
  if (telemetryEntry.found && telemetryEntry.value !== undefined && telemetryEntry.value !== null) {
    const parsed = parseBooleanValue(telemetryEntry.value)
    if (parsed === null) {
      return {
        status: 'invalid',
        source,
        error: 'Invalid disableTelemetry value in managed policy.',
        errorCode: 'invalid-disable-telemetry'
      }
    }
    if (parsed) {
      disableTelemetry = true
    }
  }

  const parsedRuntime = parseManagedRuntimePolicy(entries, source)
  if (!parsedRuntime.ok) {
    return parsedRuntime.state
  }

  const switches: OrcaManagedFeatureSwitches = {}
  for (const name of ORCA_MANAGED_FEATURE_SWITCHES) {
    const entry = readCaseInsensitiveKey(entries, name)
    if (!entry.found || entry.value === undefined || entry.value === null) {
      continue
    }
    const parsed = parseBooleanValue(entry.value)
    if (parsed === null) {
      return {
        status: 'invalid',
        source,
        error: `Invalid ${name} value in managed policy.`,
        errorCode: 'invalid-feature-switch'
      }
    }
    if (parsed) {
      switches[name] = true
    }
  }

  const effectiveRequireSignIn = requireSignIn ?? Boolean(allowedOrgIds?.length)
  if (!effectiveRequireSignIn && allowedOrgIds?.length) {
    return {
      status: 'invalid',
      source,
      error: 'allowedOrgIds cannot be set when requireSignIn is false.',
      errorCode: 'allowed-org-ids-without-sign-in'
    }
  }
  if (
    !effectiveRequireSignIn &&
    !disableTelemetry &&
    !parsedRuntime.runtime &&
    Object.keys(switches).length === 0
  ) {
    return { status: 'none' }
  }

  return {
    status: 'active',
    policy: {
      requireSignIn: effectiveRequireSignIn,
      ...(allowedOrgIds ? { allowedOrgIds } : {}),
      ...(ssoDomainHint ? { ssoDomainHint } : {}),
      offlineGraceHours,
      ...(disableTelemetry ? { disableTelemetry: true } : {}),
      ...(parsedRuntime.runtime ? { runtime: parsedRuntime.runtime } : {}),
      ...switches,
      source
    }
  }
}
