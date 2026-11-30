/**
 * One launch's own account, set by the caller (a worker the coordinator gave an account) and read
 * by the spawn: it wins over the host's selected account for that launch only, so the host's
 * selection and every other pane stay as they were.
 */
export const CLAUDE_LAUNCH_ACCOUNT_PIN_ENV = 'ORCA_LAUNCH_CLAUDE_CONFIG_DIR'
export const CODEX_LAUNCH_ACCOUNT_PIN_ENV = 'ORCA_LAUNCH_CODEX_HOME'

type LaunchEnv = Readonly<Record<string, string | undefined>> | undefined

function pinnedPath(env: LaunchEnv, key: string): string | null {
  const value = env?.[key]
  // Only an absolute path: a relative one would resolve against the worktree.
  return value && (value.startsWith('/') || /^[A-Za-z]:[\\/]/.test(value)) ? value : null
}

export function claudeLaunchAccountPin(env: LaunchEnv): string | null {
  return pinnedPath(env, CLAUDE_LAUNCH_ACCOUNT_PIN_ENV)
}

export function codexLaunchAccountPin(env: LaunchEnv): string | null {
  return pinnedPath(env, CODEX_LAUNCH_ACCOUNT_PIN_ENV)
}
