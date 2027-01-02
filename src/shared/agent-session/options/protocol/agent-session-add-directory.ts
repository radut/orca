/** The most folders `/add-dir` keeps for one chat; each becomes a `--add-dir` on its next start. */
export const AGENT_SESSION_ADDED_DIRECTORIES_MAX = 32

/** Longest typed `/add-dir` argument the host reads. */
export const AGENT_SESSION_ADD_DIRECTORY_PATH_MAX_LENGTH = 4096

/** `live` false: a running agent gets the folder only once the chat restarts. */
export type AgentSessionAddDirectoryResult =
  | { status: 'added'; directory: string; live: boolean }
  | { status: 'unchanged'; directory: string }
  | { status: 'refused'; error: string }

/** Folders a record keeps from `/add-dir`; a malformed list invalidates the record. */
export function isAgentSessionAddedDirectories(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= AGENT_SESSION_ADDED_DIRECTORIES_MAX &&
    value.every(
      (entry) =>
        typeof entry === 'string' &&
        entry.length > 0 &&
        entry.length <= AGENT_SESSION_ADD_DIRECTORY_PATH_MAX_LENGTH &&
        !entry.includes('\0') &&
        !entry.startsWith('-')
    )
  )
}
