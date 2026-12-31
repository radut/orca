// A launch's workspace or project account pin: read once, so the flag probe and the spawn agree.

import type { AccountPinTarget } from '../../../../shared/agent-accounts/agent-account-pin'
import type { ClaudeProfileRouter } from '../../../claude-accounts/profiles/routing/claude-profile-router'
import { claudePinnedAccountId } from '../../../claude-accounts/profiles/routing/claude-profile-project-pin'
import { resolveStructuredClaudeAccountHomePath } from '../../../runtime/agent-session/environment/structured-agent-account-home'
import { claudeConfigDirEnvPatch, defaultClaudeConfigDir } from './claude-config-dir-pin'

/** A launch reads its workspace's pin once: the flag probe and the spawn must run as one account. */
export type ClaudeLaunchPinTarget = AccountPinTarget & { probedPin?: string | null }

export function claudeLaunchPinTarget(
  router: Pick<ClaudeProfileRouter, 'savedAccount'> | undefined,
  worktreeId: string | undefined
): ClaudeLaunchPinTarget {
  return {
    ...(worktreeId ? { worktreeId } : {}),
    probedPin: router ? claudePinnedAccountId(router, { worktreeId }) : null
  }
}

/** System default holds the pinned login, so a configured launch directory must not override it.
 *  Keep the directory spelled as set: flag refusals are cached by the literal directory. */
export function pinSystemDefaultConfigDir(
  router: Pick<ClaudeProfileRouter, 'userConfigDirAsSet'>,
  env: Record<string, string>
): void {
  const userConfigDir = router.userConfigDirAsSet()
  if (userConfigDir) {
    env.CLAUDE_CONFIG_DIR = userConfigDir
  } else {
    delete env.CLAUDE_CONFIG_DIR
  }
}

/** Pins the account a launch would run under now, without preparing its folder: managed settings
 *  can refuse flags per account, so flag checks must ask as that account. */
export async function withClaudeLaunchAccountPin(
  router: ClaudeProfileRouter | undefined,
  env: Record<string, string>,
  recordHome: string,
  followDesktopSelection = false,
  pinTarget: ClaudeLaunchPinTarget = {}
): Promise<Record<string, string>> {
  const account = await resolveClaudeLaunchAccount(
    router,
    env,
    recordHome,
    followDesktopSelection,
    pinTarget
  )
  if (router && account.pinnedSystemDefault) {
    // Probe with the directory the spawn will use, so its refusals and this probe share a key.
    const pinned = { ...env }
    pinSystemDefaultConfigDir(router, pinned)
    return pinned
  }
  return { ...env, ...claudeConfigDirEnvPatch(account.home, { env }) }
}

/** The home a launch runs under now: its workspace's or project's pin, else the current selection,
 *  not the record's old home. A pinned account's missing folder refuses: writing there recreates it. */
export async function claudeLaunchAccountHome(
  router: Pick<ClaudeProfileRouter, 'systemDefaultHome' | 'savedAccount'> | undefined,
  env: Record<string, string>,
  recordHome: string,
  followDesktopSelection: boolean,
  pinTarget: ClaudeLaunchPinTarget = {}
): Promise<{ home: string; pinnedSystemDefault: boolean }> {
  return resolveClaudeLaunchAccount(
    router,
    env,
    recordHome,
    followDesktopSelection,
    pinTarget,
    true
  )
}

async function resolveClaudeLaunchAccount(
  router: Pick<ClaudeProfileRouter, 'systemDefaultHome' | 'savedAccount'> | undefined,
  env: Record<string, string>,
  recordHome: string,
  followDesktopSelection: boolean,
  pinTarget: ClaudeLaunchPinTarget,
  checkPinnedFolder = false
): Promise<{ home: string; pinnedSystemDefault: boolean }> {
  if (!router) {
    const home = followDesktopSelection ? defaultClaudeConfigDir(env) : recordHome
    return { home, pinnedSystemDefault: false }
  }
  const pin =
    pinTarget.probedPin !== undefined
      ? pinTarget.probedPin
      : claudePinnedAccountId(router, { worktreeId: pinTarget.worktreeId })
  const systemDefaultHome = router.systemDefaultHome()
  const home = await resolveStructuredClaudeAccountHomePath({
    launchEnv: env,
    wslDistro: null,
    ...(checkPinnedFolder && pin ? {} : { purpose: 'identity' as const }),
    ...(pinTarget.worktreeId ? { worktreeId: pinTarget.worktreeId } : {}),
    pin,
    getClaudeConfigDirectory: () => systemDefaultHome
  })
  return { home, pinnedSystemDefault: Boolean(pin) && home === systemDefaultHome.trim() }
}
