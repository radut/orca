// COMPAT(custom-acp-older-schema): profiles store custom ACP agents in an older build's schema; revisit 2027-06-30.
// Converts those rows into this build's rows.

import { customAcpAgentConfigSchema } from '#shared/acp/custom-acp-agents'
import { isPlainRecord } from '#shared/validation/plain-record'

const LEGACY_ROW_KEYS = new Set([
  'id',
  'name',
  'command',
  'args',
  'env',
  'disabled',
  'defaultModel',
  'newChatPermission',
  'registry'
])

// The older build installed registry binaries under <userData>/agent-runtimes/acp-registry/<id>/.
function isLegacyRegistryBinary(command: unknown, registryId: string): boolean {
  if (typeof command !== 'string') {
    return false
  }
  const segments = command.split(/[\\/]+/)
  const at = segments.indexOf('acp-registry')
  return at > 0 && segments[at - 1] === 'agent-runtimes' && segments[at + 1] === registryId
}

function isLegacyRow(row: unknown): row is Record<string, unknown> {
  return isPlainRecord(row) && Object.keys(row).every((key) => LEGACY_ROW_KEYS.has(key))
}

function convertedRegistry(row: Record<string, unknown>): Record<string, string> | null {
  const registry = row.registry
  if (!isPlainRecord(registry) || typeof registry.id !== 'string') {
    return null
  }
  if (typeof registry.version !== 'string' || !isLegacyRegistryBinary(row.command, registry.id)) {
    return null
  }
  return { id: registry.id, version: registry.version, distribution: 'binary' }
}

function convertLegacyRow(row: Record<string, unknown>): {
  converted: Record<string, unknown> | null
  failedFields: string[]
} {
  const env = isPlainRecord(row.env) && Object.keys(row.env).length > 0 ? row.env : undefined
  const plain = {
    id: row.id,
    name: row.name,
    command: row.command,
    ...(row.args !== undefined ? { args: row.args } : {}),
    ...(env ? { env } : {})
  }
  const registry = convertedRegistry(row)
  // A registry tag that doesn't fit leaves a plain custom agent running the same command.
  const candidates = registry ? [{ ...plain, registry }, plain] : [plain]
  let failedFields: string[] = []
  for (const candidate of candidates) {
    const parsed = customAcpAgentConfigSchema.safeParse(candidate)
    if (parsed.success) {
      return { converted: candidate, failedFields: [] }
    }
    // Only the top-level field: deeper paths would name env keys.
    failedFields = [...new Set(parsed.error.issues.map((issue) => String(issue.path[0] ?? 'row')))]
  }
  return { converted: null, failedFields }
}

function safeIdForLog(id: unknown): string {
  return typeof id === 'string' ? JSON.stringify(id.slice(0, 64)) : '(no id)'
}

function sameRow(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

/**
 * Rows in the older schema are kept as saved under `legacyCustomAcpAgents` and replaced by
 * converted rows; disabled or unconvertible rows stay only there. Rows this build reads, or
 * that the older build could not have written, pass through unchanged.
 */
export function migrateLegacyCustomAcpAgents(
  savedAgents: unknown,
  savedLegacyAgents: unknown
): { customAcpAgents: unknown; legacyCustomAcpAgents?: unknown[] } {
  if (!Array.isArray(savedAgents)) {
    return { customAcpAgents: savedAgents }
  }
  const legacy: unknown[] = Array.isArray(savedLegacyAgents) ? [...savedLegacyAgents] : []
  let movedAny = false
  const agents: unknown[] = []
  for (const row of savedAgents) {
    if (customAcpAgentConfigSchema.safeParse(row).success || !isLegacyRow(row)) {
      agents.push(row)
      continue
    }
    movedAny = true
    if (!legacy.some((kept) => sameRow(kept, row))) {
      legacy.push(row)
    }
    const id = safeIdForLog(row.id)
    if (row.disabled === true) {
      console.warn(`[custom-acp] Kept switched-off agent ${id} only in legacyCustomAcpAgents`)
      continue
    }
    const { converted, failedFields } = convertLegacyRow(row)
    if (converted) {
      agents.push(converted)
      continue
    }
    console.warn(
      `[custom-acp] Could not convert saved agent ${id} (${failedFields.join(', ')}); kept in legacyCustomAcpAgents`
    )
  }
  return movedAny
    ? { customAcpAgents: agents, legacyCustomAcpAgents: legacy }
    : { customAcpAgents: savedAgents }
}
