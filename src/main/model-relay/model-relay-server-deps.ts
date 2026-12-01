// What the relay server needs from its host (accounts, tokens, trust); kept apart so the server stays readable.
import type { ModelRelayAccounting } from './model-relay-accounting'
import type { ModelRelayAccountHome } from './model-relay-credentials'
import type { ModelRelayLaunch, ModelRelayLaunchTokens } from './model-relay-launch-tokens'
import type { ModelRelayAgent } from './model-relay-routes'

export type ModelRelayServerDeps = {
  tokens: ModelRelayLaunchTokens
  accounting: ModelRelayAccounting
  /** Where an account's login lives here; null when this coordinator has no such account. */
  accountHome: (agent: ModelRelayAgent, accountId: string | null) => ModelRelayAccountHome | null
  /** A usage limit on the launch's account: the account to move it to, or undefined to pass it on. */
  onUsageLimit?: (
    launch: ModelRelayLaunch,
    resetsAt: number | null
  ) => Promise<string | null | undefined>
  /** The relay is the only refresher of these logins (the coordinator's own agents use it too).
   *  Otherwise the coordinator's CLIs refresh them, and an expired login waits for that. */
  ownsRefresh: boolean
  /** The login expired and nothing here may refresh it: remote agents wait until something does. */
  onLoginWaiting?: (account: ModelRelayAccountHome) => void
  /** Whether the launch's host may still use this coordinator's accounts (trust can drop). */
  launchAllowed?: (launch: ModelRelayLaunch) => boolean
  /** Mutual TLS: only hosts with a client certificate from this CA connect, and a token is honoured
   *  only from the host its certificate names (URI SAN orca-host:<environmentId>). */
  tls?: { cert: Buffer; key: Buffer; clientCa: Buffer }
  /** What a host's own Orca may fetch on its client certificate alone: the repositories of the
   *  work placed on it; empty refuses. Only consulted with mutual TLS. */
  hostGitReadScope?: (environmentId: string) => Promise<readonly string[]>
  /** Where the coordinator keeps the bare copies workers' pushes are checked in. */
  gitMirrorRoot: string
  /** One line per request: method, route, status; never a header or a body. */
  log?: (line: string) => void
  /** Why this coordinator must not act for anyone now (another copy leads), or undefined. While set, nothing is
   *  relayed: no login is refreshed and no push is forwarded. */
  fenced?: () => string | undefined
}
