import type { RuntimeTerminalWaitBlockedReason } from '../../../../../../../../shared/terminal/runtime/runtime-terminal-contracts'
import { getRepoIdFromWorktreeId } from '../../../../../../../../shared/worktree/id'
import { findTerminalWaitBlockedSignal } from '../../../../../../agent-state-rules/blocked-text-layer'

const FOLDER_TRUST_REASONS: ReadonlySet<RuntimeTerminalWaitBlockedReason> = new Set([
  'agent-trust-workspace',
  'codex-trust-workspace'
])

/** A worker host nobody watches never answers the folder-trust prompt; say how to pre-trust its repo. */
export function folderTrustHint(screen: string | undefined, worktreeId: string | null): string {
  const reason = screen ? findTerminalWaitBlockedSignal(screen)?.reason : undefined
  if (!reason || !FOLDER_TRUST_REASONS.has(reason)) {
    return ''
  }
  const repo = worktreeId ? `id:${getRepoIdFromWorktreeId(worktreeId)}` : '<selector>'
  return ` Its agent is asking whether to trust its folder. Pre-trust the repo on this Orca host with \`orca repo set --repo ${repo} --agent-workspace-trust pre-trust --environment <host>\` (drop --environment when running on the host itself), then start the worker again.`
}
