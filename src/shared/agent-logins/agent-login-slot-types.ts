// Login switching through one stable path per agent: the agent's own default login file is a link
// to the selected login's copy, so a switch retargets the link instead of relaunching the agent.

/** How a running agent sees a switch: `live` rereads its login file on its own; `next-session`
 *  keeps the login it started with until its next start (chats restart idle on their next turn). */
export type AgentLoginSwitchReach = 'live' | 'next-session'

/** Why an agent can't use a linked login file on this host. */
export type AgentLoginUnsupportedReason =
  /** The login lives in the OS keychain, which a file link can't redirect. */
  | 'keychain'
  /** Orca's own saved accounts for this agent switch it already. */
  | 'own-accounts'
  /** The login sits in a database with the agent's other data. */
  | 'database'
  /** The keys sit inside the agent's general configuration. */
  | 'mixed-config'
  /** No single login file is documented for this host. */
  | 'unknown-location'
  /** Shares another agent's login (Claude Agent Teams runs Claude Code). */
  | 'follows-claude'

export type AgentLoginUsageWindow = {
  kind: 'session' | 'weekly' | 'monthly' | 'other'
  usedPercent: number
  resetsAt: number | null
}

export type AgentLoginView = {
  id: string
  label: string
  /** `original`: the login the default file held at Convert; `account`: an Orca saved account;
   *  `added`: one signed in while switched to an empty login. */
  source: 'original' | 'account' | 'added'
  /** The login file holds a sign-in; false for a new login that still waits for one. */
  signedIn: boolean
  usage: AgentLoginUsageWindow[]
  /** An account that names no person, shown as "Account N"; the label is then empty. */
  ordinal?: number
  /** Set while the login's usage is used up; null when that is unknown. */
  exhaustedUntil?: number | null
}

export type AgentLoginSlotView = {
  agent: string
  /** The agent's name for people. */
  name: string
  /** The agent's own default login file on this host, the path Convert turns into a link. */
  loginPath: string | null
  unsupported?: AgentLoginUnsupportedReason
  reach: AgentLoginSwitchReach
  /** Convert done: the default file is a link Orca retargets. */
  adopted: boolean
  autoSwitch: boolean
  activeLoginId: string | null
  logins: AgentLoginView[]
  /** Every login is used up: the earliest time one has usage again (null when unknown). */
  allExhaustedUntil?: number | null
  /** Agent declared by the person (its login file picked by hand), not built in. */
  custom?: true
}

export type AgentLoginSlotsState = {
  slots: AgentLoginSlotView[]
}
