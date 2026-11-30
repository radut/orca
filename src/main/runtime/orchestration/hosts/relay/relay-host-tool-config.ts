import { join } from 'node:path'
import { getAppEnvironment } from '../../../../../shared/app-lifecycle/app-environment'
import { relayClientMaterial, writeRelayClientFile } from './relay-client-store'
import { setRelayGitRewrites } from '../../../../git/command-runner/git-environment/relay-git-rewrites'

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
  /** This host's forwarder, which a launch's Authorization header is scoped to. */
  forwarderBase: string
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
    npmrcPath: join(getAppEnvironment().getPath('userData'), 'relay-client', 'npmrc'),
    forwarderBase: base
  }
}

/**
 * Points the git this Orca itself runs on a relay host (worktree creation, restore fetches) at the
 * relay too, through the loopback forwarder that presents the host's certificate. Only Orca's own
 * git runner gets the rules; the owner's terminals and other children keep their environment. It
 * covers all of this Orca's git, so a relay host's Orca is a dedicated worker (its own OS user),
 * not someone's daily app, whose github.com/gitlab.com remotes would then go to the relay too.
 * A no-op until a coordinator has set this host's relay.
 */
export async function applyRelayGitToHostProcess(): Promise<boolean> {
  const config = await relayHostToolConfig()
  setRelayGitRewrites(config?.gitConfig ?? null)
  return config !== null
}
