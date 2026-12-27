import type { AiReviewTarget } from '../../ai-review/ai-review-host'
import type { RuntimeStoreSettings } from './runtime-store-settings'
import {
  localGitOptionsForTarget,
  requireLocalRuntimeGitRoute,
  type RuntimeGitTarget
} from '../integrations/git/runtime-git-command-target'
import { localAgentRuntimeTargetForTarget } from '../integrations/git/runtime-git-generation-context'

/** The worktree a Review with AI run uses, on this host; SSH hosts this process does not serve throw. */
export function localAiReviewTarget(
  target: RuntimeGitTarget,
  settings: Pick<RuntimeStoreSettings, 'agentCmdOverrides' | 'aiReview'>,
  agentEnvironment: AiReviewTarget['agentEnvironment']
): AiReviewTarget {
  requireLocalRuntimeGitRoute(target)
  return {
    worktreeId: target.worktree.id,
    selector: `id:${target.worktree.id}`,
    cwd: target.worktree.path,
    gitOptions: localGitOptionsForTarget(target),
    agentEnvironment,
    agentRuntimeTarget: localAgentRuntimeTargetForTarget(target),
    agentCmdOverrides: settings.agentCmdOverrides,
    hostSettings: settings.aiReview
  }
}
