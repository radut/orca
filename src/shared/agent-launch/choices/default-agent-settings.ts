import type { GlobalSettings } from '../../settings/global-settings-types'
import type { TuiAgent } from '../catalog/tui-agent'
import { isTuiAgent } from '../catalog/tui-agent-config'

type DefaultAgentSettings = Pick<
  GlobalSettings,
  'defaultTuiAgent' | 'newWorkspaceSetupOnly' | 'defaultCustomAcpAgent'
>
export type DefaultAgentChoice = TuiAgent | 'blank'

export function buildDefaultAgentSettingsUpdate(
  next: TuiAgent | 'blank' | null
): DefaultAgentSettings {
  // Clear the retired flag so older peers also see a regular agent or shell default; any choice
  // made here replaces a custom ACP default.
  return { defaultTuiAgent: next, newWorkspaceSetupOnly: false, defaultCustomAcpAgent: null }
}

/** A project's saved default; anything else (absent, null, an agent this build doesn't know) follows the global one. */
export function normalizeProjectDefaultTuiAgent(value: unknown): DefaultAgentChoice | undefined {
  return value === 'blank' || isTuiAgent(value) ? value : undefined
}

/** The person's explicit pick, then the project's default, then the host's global default. */
export function resolveDefaultTuiAgent<G>(
  explicit: DefaultAgentChoice | null | undefined,
  project: { defaultTuiAgent?: unknown } | null | undefined,
  global: { defaultTuiAgent?: G } | null | undefined
): DefaultAgentChoice | G | undefined {
  return (
    explicit ?? normalizeProjectDefaultTuiAgent(project?.defaultTuiAgent) ?? global?.defaultTuiAgent
  )
}
