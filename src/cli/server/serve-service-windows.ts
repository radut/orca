import { mkdirSync, writeFileSync } from 'node:fs'
import { win32 } from 'node:path'
import { windowsSystem32Binary } from '@orca/process-host/windows-system-binary'
import { RuntimeClientError } from '../runtime/connection/types'
import { encodeServeTaskXml } from '../runtime/serve/supervision/serve-task-scheduler'
import type { ServeServiceSpec } from '../runtime/serve/supervision/serve-service-unit'
import { schtasksPath } from '../../shared/remote-runtime/serve-supervisor/serve-task-scheduler-paths'
import type { ServeServiceDeps, ServeServiceStatus } from './serve-service'

/** The task runs as the installing user; its logon trigger is scoped to them. */
export function windowsServiceIdentity(deps: ServeServiceDeps): {
  windowsUserId: string
  windowsConsoleHostPath: string
} {
  const user = deps.env.USERNAME?.trim()
  if (!user) {
    throw new RuntimeClientError(
      'unsupported_platform',
      'USERNAME is not set, so the logon task cannot be scoped to this user.'
    )
  }
  // Over SSH a local account reports WORKGROUP, which schtasks cannot map to a SID.
  const userDomain = deps.env.USERDOMAIN?.trim()
  const domain =
    userDomain && userDomain.toUpperCase() !== 'WORKGROUP'
      ? userDomain
      : deps.env.COMPUTERNAME?.trim()
  return {
    windowsUserId: domain ? `${domain}\\${user}` : user,
    windowsConsoleHostPath: windowsSystem32Binary('conhost.exe', deps.env)
  }
}

/** Task XML cannot set ORCA_USER_DATA_PATH, so only the default profile can be served. */
export function requireDefaultWindowsProfile(userDataPath: string, defaultPath: string): void {
  if (win32.resolve(userDataPath).toLowerCase() !== win32.resolve(defaultPath).toLowerCase()) {
    throw new RuntimeClientError(
      'unsupported_platform',
      `\`orca serve service\` on Windows serves only the default profile (${defaultPath}); Task Scheduler cannot pin ${userDataPath}. Run \`orca serve\` for that profile under a service wrapper of your own.`
    )
  }
}

async function mustRun(deps: ServeServiceDeps, args: string[]): Promise<void> {
  const program = schtasksPath(deps.env)
  const result = await deps.run(program, args)
  if (result.code !== 0) {
    throw new RuntimeClientError(
      'service_manager_failed',
      `\`schtasks ${args.join(' ')}\` failed: ${result.out.trim() || `exit ${String(result.code)}`}`
    )
  }
}

export async function installWindowsServeTask(
  deps: ServeServiceDeps,
  spec: ServeServiceSpec
): Promise<Record<string, unknown>> {
  mkdirSync(win32.dirname(spec.unitPath), { recursive: true })
  writeFileSync(spec.unitPath, encodeServeTaskXml(spec.content))
  // /Create /F replaces the definition but leaves a running instance on the old command line.
  await deps.run(schtasksPath(deps.env), ['/End', '/TN', spec.name])
  await mustRun(deps, ['/Create', '/TN', spec.name, '/XML', spec.unitPath, '/F'])
  await mustRun(deps, ['/Run', '/TN', spec.name])
  return { installed: true, manager: spec.manager, name: spec.name, unitPath: spec.unitPath }
}

function csvFields(line: string): string[] {
  return [...line.matchAll(/"((?:[^"]|"")*)"/g)].map((match) => match[1].replace(/""/g, '"'))
}

/** schtasks prints no pid, and its status column is localized: only Running/Ready are trusted. */
export async function readWindowsServeTaskStatus(
  deps: ServeServiceDeps,
  base: Omit<ServeServiceStatus, 'verdict' | 'pid' | 'detail'>
): Promise<ServeServiceStatus> {
  const result = await deps.run(schtasksPath(deps.env), [
    '/Query',
    '/TN',
    base.name,
    '/FO',
    'CSV',
    '/NH'
  ])
  if (result.code !== 0) {
    // Without the definition file, a failed query means install never ran or uninstall finished.
    return base.installed || result.code === null
      ? {
          ...base,
          verdict: 'unverifiable',
          pid: null,
          detail: result.out.trim() || 'schtasks failed'
        }
      : { ...base, verdict: 'exited', pid: null, detail: 'not registered' }
  }
  const row = result.out.split(/\r?\n/).find((line) => line.trim().startsWith('"'))
  const state = row ? (csvFields(row)[2] ?? '') : ''
  if (state === 'Running') {
    return { ...base, verdict: 'live', pid: null, detail: state }
  }
  if (state === 'Ready' || state === 'Disabled') {
    return { ...base, verdict: 'exited', pid: null, detail: state }
  }
  return {
    ...base,
    verdict: 'unverifiable',
    pid: null,
    detail: state || 'unrecognized schtasks output'
  }
}
