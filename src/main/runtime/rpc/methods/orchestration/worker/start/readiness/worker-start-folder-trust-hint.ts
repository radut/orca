import type { RuntimeTerminalWaitBlockedReason } from '../../../../../../../../shared/terminal/runtime/runtime-terminal-contracts'
import type { OrcaRuntimeService } from '../../../../../../orca-runtime'
import { getRepoIdFromWorktreeId } from '../../../../../../../../shared/worktree/id'

const FOLDER_TRUST_REASONS: ReadonlySet<RuntimeTerminalWaitBlockedReason> = new Set([
  'agent-trust-workspace',
  'codex-trust-workspace'
])

/** A worker host nobody watches never answers the folder-trust prompt; say how to pre-trust its repo. */
export function folderTrustHint(
  blocked: RuntimeTerminalWaitBlockedReason | undefined,
  worktreeId: string | null
): string {
  if (!blocked || !FOLDER_TRUST_REASONS.has(blocked)) {
    return ''
  }
  const repo = worktreeId ? `id:${getRepoIdFromWorktreeId(worktreeId)}` : '<selector>'
  return ` Its agent is asking whether to trust its folder. Pre-trust the repo on this Orca host with \`orca repo set --repo ${repo} --agent-workspace-trust pre-trust --environment <host>\` (drop --environment when running on the host itself), then start the worker again.`
}

/** The screen only a person can answer that the pane shows now: one tail read, no waiter kept. */
export async function blockedReasonNow({
  runtime,
  terminalHandle
}: {
  runtime: Pick<OrcaRuntimeService, 'waitForTerminal'>
  terminalHandle: string
}): Promise<RuntimeTerminalWaitBlockedReason | undefined> {
  const probe = await runtime
    .waitForTerminal(terminalHandle, { condition: 'tui-idle', launchReadiness: true, timeoutMs: 1 })
    .catch(() => null)
  return probe?.satisfied === false ? probe.blockedReason : undefined
}
