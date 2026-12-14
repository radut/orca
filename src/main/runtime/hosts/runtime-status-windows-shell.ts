import { resolveAvailableWindowsTerminalShell } from '../../../shared/shell/launch/windows-terminal-shell'
import { readCachedGitBashAvailability } from '../../pty/shell-startup/git-bash'

type ConfiguredWindowsShell = Parameters<typeof resolveAvailableWindowsTerminalShell>[0]

/** The Windows shell new terminals get here, and whether Git Bash is installed (Windows only). */
export function windowsTerminalShellStatus(configuredShell: ConfiguredWindowsShell) {
  const gitBashAvailable =
    process.platform === 'win32' ? readCachedGitBashAvailability() : undefined
  return {
    terminalWindowsShell:
      resolveAvailableWindowsTerminalShell(configuredShell, gitBashAvailable) ?? null,
    ...(gitBashAvailable !== undefined ? { gitBashAvailable } : {})
  }
}
