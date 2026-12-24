import type { CodexAppServerConnection } from '../../app-server/codex-app-server-connection-types'

const CONFIG_READ_TIMEOUT_MS = 3_000

/** A thread's developerInstructions replace the user's own `developer_instructions` from
 *  config.toml, so Orca's follow theirs; a config that can't be read leaves Orca's alone. */
export async function withConfiguredDeveloperInstructions(
  connection: Pick<CodexAppServerConnection, 'request'>,
  cwd: string,
  orca: string
): Promise<string> {
  try {
    const response: unknown = await connection.request(
      'config/read',
      { cwd },
      { timeoutMs: CONFIG_READ_TIMEOUT_MS }
    )
    const config =
      typeof response === 'object' && response !== null && 'config' in response
        ? response.config
        : null
    const own =
      typeof config === 'object' && config !== null && 'developer_instructions' in config
        ? config.developer_instructions
        : null
    return typeof own === 'string' && own.trim() ? `${own.trim()}\n\n${orca}` : orca
  } catch {
    return orca
  }
}
