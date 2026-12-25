import { access, readdir, rm } from 'node:fs/promises'
import { join, win32 } from 'node:path'
import { runProcess } from '@orca/process-host'
import { SERVE_LAUNCHD_LABEL_PREFIX } from './serve-bundle-coordination'
import { resolveSystemdServeUnitDirectory } from './systemd-serve-unit-directory'
import { errorMessage } from '../../errors/error-message'
import {
  SERVE_TASK_NAME_PREFIX,
  schtasksPath,
  serveTaskDefinitionDirectory
} from './serve-task-scheduler-paths'

/** One `orca serve service install` unit; profiles other than the default carry a hash suffix. */
export type InstalledServeServiceUnit = {
  manager: 'launchd' | 'systemd' | 'taskscheduler'
  name: string
  unitPath: string
}

export type ServeServiceRun = (
  program: string,
  args: string[]
) => Promise<{ code: number | null; out: string }>

export const runServeServiceManager: ServeServiceRun = async (program, args) => {
  try {
    const result = await runProcess({ program, args, timeoutMs: 20_000 })
    return { code: result.timedOut ? null : result.code, out: `${result.stdout}${result.stderr}` }
  } catch (error) {
    return { code: null, out: errorMessage(error) }
  }
}

function launchdDir(homeDir: string): string {
  return join(homeDir, 'Library', 'LaunchAgents')
}

async function listNames(dir: string, matches: (file: string) => boolean): Promise<string[]> {
  try {
    return (await readdir(dir)).filter(matches)
  } catch {
    return []
  }
}

export async function listInstalledServeServiceUnits(
  platform: NodeJS.Platform,
  homeDir: string,
  options: { runtimeDir?: string; run?: ServeServiceRun } = {}
): Promise<InstalledServeServiceUnit[]> {
  if (platform === 'darwin') {
    const dir = launchdDir(homeDir)
    const label = new RegExp(
      `^${SERVE_LAUNCHD_LABEL_PREFIX.replace(/\./g, '\\.')}(\\.[0-9a-f]{8})?\\.plist$`
    )
    return (await listNames(dir, (file) => label.test(file))).map(
      (file): InstalledServeServiceUnit => ({
        manager: 'launchd',
        name: file.slice(0, -'.plist'.length),
        unitPath: join(dir, file)
      })
    )
  }
  if (platform === 'linux') {
    const dir = await resolveSystemdServeUnitDirectory(
      homeDir,
      options.runtimeDir ?? process.env.XDG_RUNTIME_DIR,
      options.run ?? runServeServiceManager
    )
    return (await listNames(dir, (file) => /^orca-serve(-[0-9a-f]{8})?\.service$/.test(file))).map(
      (file): InstalledServeServiceUnit => ({
        manager: 'systemd',
        name: file,
        unitPath: join(dir, file)
      })
    )
  }
  if (platform === 'win32') {
    const dir = serveTaskDefinitionDirectory(homeDir)
    const file = new RegExp(`^${SERVE_TASK_NAME_PREFIX}(-[A-Za-z0-9._-]+)?\\.xml$`)
    return (await listNames(dir, (name) => file.test(name))).map(
      (name): InstalledServeServiceUnit => ({
        manager: 'taskscheduler',
        name: name.slice(0, -'.xml'.length),
        unitPath: win32.join(dir, name)
      })
    )
  }
  return []
}

async function stopServeServiceUnit(
  unit: InstalledServeServiceUnit,
  run: ServeServiceRun,
  uid: number
): Promise<void> {
  if (unit.manager === 'launchd') {
    await run('launchctl', ['bootout', `gui/${uid}/${unit.name}`])
  } else if (unit.manager === 'systemd') {
    await run('systemctl', ['--user', 'disable', '--now', unit.name])
  } else {
    // /End stops the running instance; /Delete alone would leave the server up.
    await run(schtasksPath(), ['/End', '/TN', unit.name])
    await run(schtasksPath(), ['/Delete', '/TN', unit.name, '/F'])
  }
}

/** Stops the unit, then deletes it; true when a unit file was there. */
export async function removeServeServiceUnit(
  unit: InstalledServeServiceUnit,
  run: ServeServiceRun,
  uid: number
): Promise<boolean> {
  await stopServeServiceUnit(unit, run, uid)
  const existed = await access(unit.unitPath).then(
    () => true,
    () => false
  )
  await rm(unit.unitPath, { force: true })
  if (unit.manager === 'systemd') {
    await run('systemctl', ['--user', 'daemon-reload'])
  }
  return existed
}
