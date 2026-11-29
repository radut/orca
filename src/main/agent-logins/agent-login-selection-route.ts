// The account services ask here before saving a selection: a converted agent's pick moves its login
// link instead. Kept apart from the service so account code imports nothing heavy.
type SelectionRoute = (agent: string, accountId: string | null) => Promise<boolean>

let route: SelectionRoute | null = null

export function installAgentLoginSelectionRoute(next: SelectionRoute): void {
  route = next
}

/** True when the agent is converted and the saved-account pick moved its link instead. */
export function routeAdoptedSelection(agent: string, accountId: string | null): Promise<boolean> {
  return route ? route(agent, accountId) : Promise.resolve(false)
}
