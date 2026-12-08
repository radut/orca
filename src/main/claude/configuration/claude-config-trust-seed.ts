import { randomUUID } from 'node:crypto'
import { link, open, rm, stat, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { parseWslUncPath } from '../../../shared/file-access/wsl-paths'
import { isHardLinkUnsupported } from '../../filesystem/hard-link-unsupported-error'
import { runSerializedForClaudeConfig } from './claude-global-config-lock'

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
  // In Orca's queue for this file, so no concurrent merge reads a seed still being written.
  const seeded = await runSerializedForClaudeConfig(args.configFile, () =>
    seedClaudeConfigWithTrust(args.configFile, args.folderKeys)
  )
  return seeded ? 'updated' : retry()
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
  const contents = `${JSON.stringify({ projects }, null, 2)}\n`
  const staged = `${configFile}.orca-trust-${randomUUID()}.tmp`
  try {
    await writeFile(staged, contents, { flag: 'wx', mode: 0o600 })
    // A hard link publishes atomically and fails with EEXIST rather than replace Claude's file.
    return await link(staged, configFile).then(
      () => true,
      (error: unknown) =>
        isHardLinkUnsupported(error) ? createExclusively(configFile, contents) : notCreated(error)
    )
  } finally {
    await rm(staged, { force: true })
  }
}

/** Creates `file` only if absent, so it never replaces a file Claude wrote: FAT/exFAT and some
 *  shares have no hard links. A failed write removes the partial file it created. */
export async function createExclusively(file: string, contents: string): Promise<boolean> {
  const handle = await open(file, 'wx', 0o600).catch(notCreated)
  if (!handle) {
    return false
  }
  try {
    await handle.writeFile(contents)
    return true
  } catch (error) {
    await handle.close().catch(() => {})
    await rm(file, { force: true })
    throw error
  } finally {
    await handle.close().catch(() => {})
  }
}

function notCreated(error: unknown): false {
  if (error instanceof Error && 'code' in error && error.code === 'EEXIST') {
    return false
  }
  throw error
}

async function isDirectory(path: string): Promise<boolean> {
  return stat(path).then(
    (entry) => entry.isDirectory(),
    () => false
  )
}
