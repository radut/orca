// The account services ask here before saving a selection: a converted agent's pick switches its login
// file instead. Kept apart from the service so account code imports nothing heavy.
type SelectionRoute = (agent: string, accountId: string | null) => Promise<boolean>
type LinkedLoginSelection = { accountId: string; switchedAt?: number }

let route: SelectionRoute | null = null
let isLinked: ((agent: string) => boolean) | null = null
let activeLinkedAccount: ((agent: string) => LinkedLoginSelection | null) | null = null

export function installAgentLoginSelectionRoute(
  next: SelectionRoute,
  linked: (agent: string) => boolean,
  selected?: (agent: string) => LinkedLoginSelection | null
): void {
  route = next
  isLinked = linked
  activeLinkedAccount = selected ?? null
}

export function usesLinkedLogin(agent: string): boolean {
  return isLinked?.(agent) === true
}

export function linkedLoginSelection(agent: string): LinkedLoginSelection | null {
  return activeLinkedAccount?.(agent) ?? null
}

/** True when the agent is converted and the saved-account pick switched its login file instead. */
export function routeAdoptedSelection(agent: string, accountId: string | null): Promise<boolean> {
  return route ? route(agent, accountId) : Promise.resolve(false)
}
