// The file work of one switch, inside the agent's lock: copy the incoming login over the agent's
// file, keep a refresh that landed after the save-back, and name the account in Claude's config.
import type { AgentLoginAdapter } from './agent-login-adapters'
import type { AgentLoginEntry } from './agent-login-catalog'
import {
  claudeAccountDigest,
  entryClaudeAccount,
  placeClaudeAccount,
  readClaudeAccount
} from './agent-login-claude-account'
import {
  copyLoginOver,
  liveLoginBackupDir,
  liveLoginDigest,
  saveLiveLogin
} from './agent-login-live-file'
import type { AgentLoginRecord } from './agent-login-state-file'

export type SwitchedFiles = { liveDigest: string | null; liveAccountDigest?: string }

export async function switchLoginFiles(args: {
  root: string
  agent: string
  adapter: AgentLoginAdapter
  env: NodeJS.ProcessEnv
  loginPath: string
  /** The record after the save-back: its liveDigest is what was saved into `from`. */
  record: AgentLoginRecord | undefined
  from: AgentLoginEntry | undefined
  to: AgentLoginEntry
}): Promise<SwitchedFiles> {
  const { loginPath, record, from, to } = args
  const current = await liveLoginDigest(loginPath)
  let liveDigest = current
  if (current === null || current !== (await liveLoginDigest(to.loginFile))) {
    const copied = await copyLoginOver(
      to.loginFile,
      loginPath,
      liveLoginBackupDir(args.root, args.agent)
    )
    liveDigest = copied.digest
    // An agent without a write lock may refresh between the save-back and the copy: with rotating
    // refresh tokens only that newest file still signs in, so it goes to the outgoing account.
    const replaced = copied.replaced ? await liveLoginDigest(copied.replaced) : null
    if (copied.replaced && from && from.id !== to.id && replaced !== record?.liveDigest) {
      await saveLiveLogin(copied.replaced, from.loginFile)
    }
  }
  const configFile = await args.adapter.claudeConfigFile?.(args.env)
  if (!configFile) {
    return { liveDigest }
  }
  const stored = record?.logins.find((login) => login.id === to.id)
  const account = await entryClaudeAccount(to, stored)
  if (account) {
    await placeClaudeAccount(configFile, account)
  }
  return { liveDigest, liveAccountDigest: claudeAccountDigest(await readClaudeAccount(configFile)) }
}
