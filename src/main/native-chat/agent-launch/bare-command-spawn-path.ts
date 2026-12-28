import { isAbsolute } from 'node:path'
import { pathEnvRelativeTo } from '../../../shared/shell/command-resolution/node-cli-command-resolution'
import { resolveCliCommandAsync } from '../../../shared/shell/command-resolution/node-cli-command-async-resolution'

/** Whether spawning bare `program` in `cwd` would miss: the spawn searches only PATH, and a
 *  relative or empty POSIX entry there under `cwd`. */
export async function bareCommandAbsentFromSpawnPath(
  program: string,
  pathEnv: string | undefined,
  cwd: string,
  signal?: AbortSignal
): Promise<boolean> {
  if (/[\\/]/.test(program)) {
    return false
  }
  const found = await resolveCliCommandAsync(program, {
    pathEnv: pathEnvRelativeTo(pathEnv, cwd),
    installDirAllowed: () => false,
    ...(signal ? { signal } : {})
  })
  return !isAbsolute(found)
}
