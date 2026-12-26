import { toast } from 'sonner'
import { useAppStore } from '@/store/index'
import { translate } from '@/i18n/i18n'
import { getNotificationWorkspaceLabels } from '@/attention/notification-workspace-labels'
import { findLiveProviderSessionPaneKey } from '@/lib/agent-session/resume/live-provider-session-pane'
import { askLiveSessionResume } from '@/components/agent-session-continuation/live-session-resume-prompt'
import { agentForksConversations } from '../../../../../../shared/agent-launch/startup/agent-resume-argv'
import { getAiVaultAgentProviderSession } from '../../../../../../shared/ai-vault/resume/ai-vault-resume-startup'
import { agentLabel } from '../../../../../../shared/ai-vault/session-display/ai-vault-session-filters'
import type { AiVaultSession } from '../../../../../../shared/ai-vault/contracts/ai-vault-types'
import { resolveOriginalPaneTarget } from './ai-vault-original-pane'
import { revealAiVaultOriginalPane } from './ai-vault-original-pane-actions'
import { describeAiVaultCliForkFailure, launchAiVaultCliFork } from './ai-vault-session-cli-fork'
import { notifyAiVaultSessionPreparationFailure } from '../../../../lib/agent-session/resume/history/ai-vault-session-launch-feedback'

/** Settles true when the resume may go ahead: no pane runs this conversation, or the user
 *  chose to resume it anyway. Going to that pane or forking a copy settles false. */
export async function admitAiVaultResumeOfLiveSession(
  session: AiVaultSession,
  worktreeId: string
): Promise<boolean> {
  const providerSession = getAiVaultAgentProviderSession(session)
  const state = useAppStore.getState()
  const paneKey = providerSession
    ? findLiveProviderSessionPaneKey(state, session.agent, providerSession)
    : null
  if (!paneKey) {
    return true
  }
  const entry = state.agentStatusByPaneKey.get(paneKey)
  const target = resolveOriginalPaneTarget({
    state,
    paneKey,
    worktreeIdHint: entry?.worktreeId,
    tabIdHint: entry?.tabId
  })
  const choice = await askLiveSessionResume({
    agentLabel: agentLabel(session.agent),
    place: target
      ? getNotificationWorkspaceLabels(useAppStore.getState(), target.worktreeId).worktreeLabel
      : translate('components.liveSessionResume.anotherPane', 'another pane'),
    canFork: agentForksConversations(session.agent)
  })
  if (choice === 'go') {
    // Re-resolve: the pane may have moved or closed while the prompt was open.
    const current = resolveOriginalPaneTarget({
      state: useAppStore.getState(),
      paneKey,
      worktreeIdHint: entry?.worktreeId,
      tabIdHint: entry?.tabId
    })
    if (current) {
      revealAiVaultOriginalPane(current)
    } else {
      toast.error(
        translate(
          'auto.components.right.sidebar.AiVaultPanel.originalPaneUnavailable',
          'Original pane is no longer available.'
        )
      )
    }
    return false
  }
  if (choice === 'fork') {
    await launchAiVaultCliFork({ session, worktreeId, confirm: null }).catch((error: unknown) =>
      notifyAiVaultSessionPreparationFailure(error, session.agent, describeAiVaultCliForkFailure)
    )
    return false
  }
  return choice === 'resume'
}
