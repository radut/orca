import { win32 } from 'node:path'
import { windowsSystem32Binary } from '@orca/process-host/windows-system-binary'

export const SERVE_TASK_NAME_PREFIX = 'orca-serve'

export function serveTaskName(userId: string): string {
  const user = (userId.split('\\').pop() ?? '').replace(/[^A-Za-z0-9._-]/g, '_')
  return user ? `${SERVE_TASK_NAME_PREFIX}-${user}` : SERVE_TASK_NAME_PREFIX
}

export function serveTaskDefinitionDirectory(homeDir: string): string {
  return win32.join(homeDir, 'AppData', 'Local', 'Orca', 'serve-service')
}

/** The registered XML stays on disk so status and uninstall find what install registered. */
export function serveTaskDefinitionPath(homeDir: string, name: string): string {
  return win32.join(serveTaskDefinitionDirectory(homeDir), `${name}.xml`)
}

/** Absolute, so a planted schtasks.exe on PATH or in the cwd is never run. */
export function schtasksPath(env: NodeJS.ProcessEnv = process.env): string {
  return windowsSystem32Binary('schtasks.exe', env)
}
