import { lstat, mkdir, readFile, realpath, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import {
  applyClaudeSettingsEdit,
  CLAUDE_SETTINGS_FILE_CHANGED,
  readClaudeSettingsView,
  type ClaudeSettingsEdit
} from '../../shared/claude-settings/claude-settings-document'
import { getDiskBaselineSignature } from '../../shared/file-write/disk-baseline-signature'
import { isDefinitiveAbsence } from '../../shared/errors/definitive-filesystem-absence'
import type {
  ClaudeUserSettingsEditReply,
  ClaudeUserSettingsRead
} from '../../shared/rpc-contract/claude-settings/claude-user-settings-params'
import {
  readUserClaudeConfigDir,
  resolveClaudeDefaultHome
} from '../claude-accounts/profiles/claude-profile-paths'
import { writeFileAtomicallyIfUnchanged } from '../filesystem/atomic-file-publication'

function userSettingsPath(): string {
  return join(
    resolveClaudeDefaultHome(homedir(), readUserClaudeConfigDir(process.env)),
    'settings.json'
  )
}

async function readText(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if (isDefinitiveAbsence(error)) {
      return null
    }
    throw error
  }
}

/** A dotfiles symlink is written through, so it stays a link; a dangling one fails in realpath. */
async function resolveWritePath(path: string): Promise<string> {
  try {
    return (await lstat(path)).isSymbolicLink() ? await realpath(path) : path
  } catch (error) {
    if (isDefinitiveAbsence(error)) {
      return path
    }
    throw error
  }
}

export async function readClaudeUserSettings(): Promise<ClaudeUserSettingsRead> {
  const path = userSettingsPath()
  return { path, view: readClaudeSettingsView(await readText(path)) }
}

function signatureOf(text: string | null): string | null {
  return text === null ? null : getDiskBaselineSignature(text)
}

export async function editClaudeUserSettings(
  revision: string | null,
  edit: ClaudeSettingsEdit
): Promise<ClaudeUserSettingsEditReply> {
  const path = userSettingsPath()
  const writePath = await resolveWritePath(path)
  const current = await readText(writePath)
  if (signatureOf(current) !== revision) {
    return { ok: false, error: CLAUDE_SETTINGS_FILE_CHANGED }
  }
  const result = applyClaudeSettingsEdit(current, edit)
  if (!result.ok) {
    return result
  }
  await mkdir(dirname(writePath), { recursive: true, mode: 0o700 })
  // env may hold API keys: an existing file keeps its mode, a new one is owner-only.
  const mode = current === null ? 0o600 : (await stat(writePath)).mode & 0o777
  if (
    !writeFileAtomicallyIfUnchanged(writePath, current, result.text, { mode, credential: true })
  ) {
    return { ok: false, error: CLAUDE_SETTINGS_FILE_CHANGED }
  }
  return { ok: true, path, view: readClaudeSettingsView(result.text) }
}
