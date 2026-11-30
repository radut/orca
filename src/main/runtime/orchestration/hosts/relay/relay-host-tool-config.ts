import { join } from 'node:path'
import { getAppEnvironment } from '../../../../../shared/app-lifecycle/app-environment'
import { relayClientMaterial, writeRelayClientFile } from './relay-client-store'

/** Forges whose git traffic goes through the coordinator's relay; their own addresses are never used. */
const RELAYED_FORGES = ['github.com', 'gitlab.com'] as const

/** The host's loopback forwarder to the relay (fixed, so host config can name it). */
export function relayForwarderBase(): string {
  const port = Number(process.env.ORCA_RELAY_FORWARDER_PORT ?? 6791)
  return `http://127.0.0.1:${Number.isInteger(port) && port > 0 && port < 65_536 ? port : 6791}`
}

export type RelayHostToolConfig = {
  /** Git settings for a launch's environment (as GIT_CONFIG_KEY_n / GIT_CONFIG_VALUE_n pairs);
   *  the launcher appends its own Authorization header entry and sets GIT_CONFIG_COUNT. */
  gitConfig: [key: string, value: string][]
  /** For NPM_CONFIG_USERCONFIG: the registry and a token read from ORCA_MODEL_RELAY_TOKEN. */
  npmrcPath: string
}

/**
 * How git and npm on this host reach the forges and the registry only through the coordinator:
 * every HTTPS and SSH form of a relayed forge is rewritten to the forwarder, and npm's registry is
 * the forwarder's. Nothing secret is written: the token comes from the launch's environment.
 * Null until a coordinator has set this host's relay.
 */
export async function relayHostToolConfig(): Promise<RelayHostToolConfig | null> {
  if (!(await relayClientMaterial())) {
    return null
  }
  const base = relayForwarderBase()
  const gitConfig: [string, string][] = RELAYED_FORGES.flatMap((forge) =>
    [`https://${forge}/`, `git@${forge}:`, `ssh://git@${forge}/`].map((form): [string, string] => [
      `url.${base}/git/${forge}/.insteadOf`,
      form
    ])
  )
  const npmrc = [
    `registry=${base}/npm/`,
    `//${base.replace(/^http:\/\//, '')}/npm/:_authToken=\${ORCA_MODEL_RELAY_TOKEN}`,
    ''
  ].join('\n')
  await writeRelayClientFile('npmrc', npmrc)
  return {
    gitConfig,
    npmrcPath: join(getAppEnvironment().getPath('userData'), 'relay-client', 'npmrc')
  }
}

// The GIT_CONFIG_* entries this process added, so a second call replaces them instead of adding more.
let applied: { start: number; count: number } | null = null

/**
 * Points the git this Orca itself runs on a relay host (worktree creation, restore fetches) at the
 * relay too, through the loopback forwarder that presents the host's certificate: the same
 * rewrite rules, added to this process's environment after any the owner set. A no-op until a
 * coordinator has set this host's relay. Launches set their own GIT_CONFIG_* and are unaffected.
 */
export async function applyRelayGitToHostProcess(): Promise<boolean> {
  const config = await relayHostToolConfig()
  if (!config) {
    return false
  }
  const env = process.env
  const start = applied?.start ?? (Number(env.GIT_CONFIG_COUNT ?? 0) || 0)
  config.gitConfig.forEach(([key, value], index) => {
    env[`GIT_CONFIG_KEY_${start + index}`] = key
    env[`GIT_CONFIG_VALUE_${start + index}`] = value
  })
  env.GIT_CONFIG_COUNT = String(start + config.gitConfig.length)
  applied = { start, count: config.gitConfig.length }
  return true
}
