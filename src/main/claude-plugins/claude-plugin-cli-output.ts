// Reads what `claude plugin ... --json` prints into the shapes Orca's Claude plugins settings show.
import {
  CLAUDE_PLUGIN_SCOPES,
  type ClaudeAvailablePlugin,
  type ClaudeInstalledPlugin,
  type ClaudeMarketplace,
  type ClaudePluginActionResult
} from '../../shared/claude-plugins/claude-plugin-manager-contract'

type JsonRecord = Record<string, unknown>

const MAX_DESCRIPTION_LENGTH = 400

function isRecord(value: unknown): value is JsonRecord {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function description(raw: unknown): string | null {
  const value = text(raw)
  return value && value.length > MAX_DESCRIPTION_LENGTH
    ? `${value.slice(0, MAX_DESCRIPTION_LENGTH - 1)}…`
    : value
}

function parseJson(stdout: string): unknown {
  try {
    return JSON.parse(stdout)
  } catch {
    throw new Error('Claude Code printed output Orca could not read.')
  }
}

function splitPluginId(id: string): { name: string; marketplace: string } {
  const at = id.lastIndexOf('@')
  return at > 0
    ? { name: id.slice(0, at), marketplace: id.slice(at + 1) }
    : { name: id, marketplace: '' }
}

function version(raw: unknown): string | null {
  const value = text(raw)
  return value && value !== 'unknown' ? value : null
}

function parseInstalledEntry(entry: unknown): ClaudeInstalledPlugin | null {
  const id = isRecord(entry) ? text(entry.id) : null
  // Session plugins are injected for one launch, such as Orca's own status hooks.
  if (!isRecord(entry) || !id || entry.scope === 'session') {
    return null
  }
  const { name, marketplace } = splitPluginId(id)
  const scope = CLAUDE_PLUGIN_SCOPES.find((known) => known === entry.scope) ?? null
  return {
    id,
    name: text(entry.displayName) ?? name,
    marketplace,
    version: version(entry.version),
    scope,
    enabled: entry.enabled === true,
    description: description(entry.summary ?? entry.description),
    builtin: marketplace === 'builtin'
  }
}

export function parseInstalledClaudePlugins(stdout: string): ClaudeInstalledPlugin[] {
  const parsed = parseJson(stdout)
  const entries = Array.isArray(parsed) ? parsed : isRecord(parsed) ? parsed.installed : null
  if (!Array.isArray(entries)) {
    throw new Error('Claude Code printed output Orca could not read.')
  }
  return entries
    .map(parseInstalledEntry)
    .filter((plugin): plugin is ClaudeInstalledPlugin => plugin !== null)
}

export function parseAvailableClaudePlugins(stdout: string): ClaudeAvailablePlugin[] {
  const parsed = parseJson(stdout)
  const entries = isRecord(parsed) ? parsed.available : null
  if (!Array.isArray(entries)) {
    throw new Error('Claude Code printed output Orca could not read.')
  }
  return entries.flatMap((entry): ClaudeAvailablePlugin[] => {
    const id = isRecord(entry) ? text(entry.pluginId) : null
    if (!isRecord(entry) || !id) {
      return []
    }
    const fromId = splitPluginId(id)
    return [
      {
        id,
        name: text(entry.name) ?? fromId.name,
        marketplace: text(entry.marketplaceName) ?? fromId.marketplace,
        version: version(entry.version),
        description: description(entry.description)
      }
    ]
  })
}

export function parseClaudeMarketplaces(stdout: string): ClaudeMarketplace[] {
  const parsed = parseJson(stdout)
  if (!Array.isArray(parsed)) {
    throw new Error('Claude Code printed output Orca could not read.')
  }
  return parsed.flatMap((entry): ClaudeMarketplace[] => {
    const name = isRecord(entry) ? text(entry.name) : null
    if (!isRecord(entry) || !name) {
      return []
    }
    const source = text(entry.repo) ?? text(entry.url) ?? text(entry.path) ?? text(entry.source)
    return [{ name, source: source ?? '' }]
  })
}

function stripFailureMark(line: string): string {
  return line.replace(/^\s*[\u2718\u2717\u00d7]\s*/u, '').trim()
}

/** The result line a mutating `--json` command prints last; stderr when it printed none. */
export function parseClaudePluginActionResult(run: {
  code: number | null
  stdout: string
  stderr: string
  timedOut: boolean
}): ClaudePluginActionResult {
  if (run.timedOut) {
    return { ok: false, message: 'Claude Code did not finish in time.' }
  }
  const lines = run.stdout.split(/\r?\n/).filter((line) => line.trim().startsWith('{'))
  for (const line of lines.toReversed()) {
    try {
      const result: unknown = JSON.parse(line)
      if (isRecord(result) && typeof result.outcome === 'string') {
        const message = text(result.message) ?? ''
        return result.outcome === 'ok' && run.code === 0
          ? { ok: true, message }
          : { ok: false, message: message || stripFailureMark(run.stderr) }
      }
    } catch {
      // A line that only starts like JSON is human output.
    }
  }
  const stderr = stripFailureMark(run.stderr)
  return run.code === 0
    ? { ok: true, message: run.stdout.trim() }
    : { ok: false, message: stderr || run.stdout.trim() || `Claude Code exited with ${run.code}.` }
}
