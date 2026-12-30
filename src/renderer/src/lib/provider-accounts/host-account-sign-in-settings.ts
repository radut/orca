import { useAppStore } from '@/store/index'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'

/** Opens the host's AI Accounts section, where a sign-in running on that host shows its link and code. */
export function openHostAccountSignInSettings(
  owner: Extract<RuntimeClientTarget, { kind: 'environment' }>,
  sectionId: 'accounts-claude' | 'accounts-codex'
): void {
  const state = useAppStore.getState()
  state.openSettingsTarget({ pane: 'accounts', repoId: null, sectionId, hostScope: owner })
  state.openSettingsPage()
}
