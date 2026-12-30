/** The host's cap on copying a chat's saved conversation for a fork. */
export const AGENT_SESSION_FORK_COPY_TIMEOUT_MS = 60_000

/** A fork's create answers only after its copy, so a client waits out the copy cap plus the start. */
export const AGENT_SESSION_FORK_CREATE_TIMEOUT_MS = AGENT_SESSION_FORK_COPY_TIMEOUT_MS + 60_000
