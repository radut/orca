import { randomUUID } from 'node:crypto'
import { link, rm, stat, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { parseWslUncPath } from '../../../shared/file-access/wsl-paths'

/**
 * Creates a Claude config that holds only these folders' trust, for a config dir Claude has not
 * written yet (a fresh account folder). Never replaces a file Claude created meanwhile: false then,
 * so the caller merges into that file instead.
 */
/** A fresh account folder has no config until Claude's first start, which would then ask. */
export async function seedWhenMissing<T extends string>(
  outcome: T | 'missing-config',
  args: { configFile: string; folderKeys: readonly string[] },
  retry: () => Promise<T | 'missing-config'>
): Promise<T | 'missing-config' | 'updated'> {
  if (outcome !== 'missing-config') {
    return outcome
  }
  return (await seedClaudeConfigWithTrust(args.configFile, args.folderKeys)) ? 'updated' : retry()
}

async function seedClaudeConfigWithTrust(
  configFile: string,
  folderKeys: readonly string[]
): Promise<boolean> {
  // A guest's config is written through WSL; its folder may not exist yet either.
  if (parseWslUncPath(configFile) || !(await isDirectory(dirname(configFile)))) {
    return false
  }
  const projects = Object.fromEntries(
    folderKeys.map((key) => [key, { hasTrustDialogAccepted: true }])
  )
  const staged = `${configFile}.orca-trust-${randomUUID()}.tmp`
  try {
    await writeFile(staged, `${JSON.stringify({ projects }, null, 2)}\n`, {
      flag: 'wx',
      mode: 0o600
    })
    // A hard link publishes atomically and fails with EEXIST rather than replace Claude's file.
    return await link(staged, configFile).then(
      () => true,
      (error: NodeJS.ErrnoException) => {
        if (error.code === 'EEXIST') {
          return false
        }
        throw error
      }
    )
  } finally {
    await rm(staged, { force: true })
  }
}

async function isDirectory(path: string): Promise<boolean> {
  return stat(path).then(
    (entry) => entry.isDirectory(),
    () => false
  )
}
