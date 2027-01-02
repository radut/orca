import { useMemo } from 'react'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { copyClipboardText } from '@/lib/clipboard/copy-clipboard-text'
import { useAppStore } from '@/store'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import { activateAndRevealWorktree } from '@/lib/workspace/activation/worktree-activation'
import { ensureWorktreeHasInitialTerminal } from '@/lib/workspace/activation/initial-surface/worktree-initial-terminal-seeding'
import { mountCreatedWorktreeStartupTabsInBackground } from '@/lib/workspace/creation/worktree-creation-background-mount'
import {
  createForkWorktree,
  forkCreationHostId,
  forkableWorktreeBranch,
  forkDisplayName,
  forkWorkspaceName,
  isForkableGitWorktree
} from '@/lib/workspace/creation/fork-worktree'
import { WORKSPACE_NAME_MAX_LENGTH } from '#shared/workspace/naming/workspace-name'
import type { TuiAgent } from '#shared/agent-launch/catalog/tui-agent'
import type { NativeChatForkRowAction } from './use-native-chat-fork'
import type { RuntimeClientTarget } from '#shared/remote-runtime/host-catalog/runtime-client-target'
import { agentReferenceNote } from '#shared/orchestration/mailbox/orchestration-agent-reference'
import { resolveStructuredSessionOrcaSessionId } from '@/runtime/native-chat/orchestration/structured-session-orca-session-id'
import { useWorktreeRuntimeTarget } from '@/runtime/rpc/targets/use-worktree-runtime-target'
import { runtimeRpcTargetForAuthorityKey } from '@/runtime/rpc/targets/runtime-client-target'
import type { ExecutionHostId } from '#shared/execution-host/execution-host'
import { useStructuredAgentSessionHostCapabilityState } from '@/runtime/native-chat/host-capabilities/structured-agent-session-host-capability'
import { AGENT_SESSION_CREATE_FORK_WORKTREE_RUNTIME_CAPABILITY } from '#shared/agent-session/lifecycle/operations/agent-session-create-capabilities'

/** How the fork runs: a worktree you drive, or a background subagent that reports back to this chat. */
export type NativeChatWorktreeForkMode = 'worktree' | 'subagent'

/** Where a fork's new worktree branches from: the project's main branch, or the source's own branch. */
export type NativeChatWorktreeForkBase = 'main' | 'current'

/** The source a fork copies, read once from one worktree record so its host and branch always agree. */
export type NativeChatWorktreeForkSource = {
  hostId?: ExecutionHostId
  repoId: string
  displayName: string
  /** Null for a detached checkout, which can still fork from the project's default base. */
  branch: string | null
}

/** The source worktree when it can be forked into a sibling worktree; null otherwise. */
export function nativeChatWorktreeForkSource(
  sourceWorktreeId: string
): NativeChatWorktreeForkSource | null {
  const state = useAppStore.getState()
  // The host first: the same worktree ID can name a checkout on several hosts, each on its own branch.
  const hostId = forkCreationHostId(state, sourceWorktreeId)
  const worktree = state.getKnownWorktreeById(sourceWorktreeId, hostId)
  const repo = worktree ? state.repos.find((entry) => entry.id === worktree.repoId) : undefined
  if (!worktree || !isForkableGitWorktree(worktree, repo, sourceWorktreeId)) {
    return null
  }
  return {
    ...(hostId ? { hostId } : {}),
    repoId: worktree.repoId,
    displayName: worktree.displayName,
    branch: forkableWorktreeBranch(worktree, repo, sourceWorktreeId)
  }
}

/** Whether a menu should offer forking this worktree's chats: a git worktree whose host can fork into another.
 *  A sidebar row names its host, since the same worktree ID can exist on several. */
export function useNativeChatWorktreeForkOffered(
  worktreeId: string,
  executionHostId?: ExecutionHostId,
  runtimeOwnerEnvironmentId?: string
): boolean {
  const ownerTarget = useWorktreeRuntimeTarget(worktreeId)
  // An SSH row a paired server lists has no target of its own; that server reaches it.
  const rowTarget = useMemo(
    () =>
      executionHostId
        ? (runtimeRpcTargetForAuthorityKey(executionHostId) ??
          (runtimeOwnerEnvironmentId
            ? { kind: 'environment' as const, environmentId: runtimeOwnerEnvironmentId }
            : null))
        : null,
    [executionHostId, runtimeOwnerEnvironmentId]
  )
  const host = useStructuredAgentSessionHostCapabilityState(
    executionHostId ? rowTarget : ownerTarget,
    AGENT_SESSION_CREATE_FORK_WORKTREE_RUNTIME_CAPABILITY
  )
  // Selected from the store, so a worktree Git refresh adds later shows the menu.
  const forkable = useAppStore((state) => {
    const worktree = state.getKnownWorktreeById(worktreeId, executionHostId)
    const repo = worktree ? state.repos.find((entry) => entry.id === worktree.repoId) : undefined
    return isForkableGitWorktree(worktree, repo, worktreeId)
  })
  return host === 'supported' && forkable
}

/** The name a fork gets and where it should land, as the dialog shows it before confirming. */
export type NativeChatWorktreeForkPlan = {
  name: string
  displayName: string
}

function shortBranch(ref: string): string {
  return ref.replace(/^refs\/heads\//, '')
}

/** The next free `<source>-fork`, `-fork-2`… among the project's worktrees, titled `Fork N of <source>`. */
export function nativeChatWorktreeForkPlan(
  source: NativeChatWorktreeForkSource
): NativeChatWorktreeForkPlan {
  const sourceTitle = source.displayName || (source.branch ? shortBranch(source.branch) : '')
  const taken = new Set(
    (selectWorktreesByRepo(useAppStore.getState())[source.repoId] ?? []).flatMap((worktree) => [
      worktree.path.split(/[\\/]/).at(-1) ?? '',
      (worktree.branch ? shortBranch(worktree.branch) : '').split('/').at(-1) ?? ''
    ])
  )
  const base = forkWorkspaceName(sourceTitle)
  // Within the slug limit, so the window's re-slugified name keeps its number and planned title.
  const candidate = (index: number): string =>
    index === 1
      ? base
      : `${base.slice(0, WORKSPACE_NAME_MAX_LENGTH - `-${index}`.length).replace(/[-._]+$/, '')}-${index}`
  let index = 1
  while (taken.has(candidate(index))) {
    index += 1
  }
  return {
    name: candidate(index),
    displayName:
      index === 1
        ? forkDisplayName(sourceTitle)
        : translate(
            'components.native-chat.fork.worktree.numberedDisplayName',
            'Fork {{number}} of {{name}}',
            { number: index, name: sourceTitle }
          )
  }
}

/** What the subagent is asked to do, plus where to send its report: back into this chat.
 *  Null (already reported) when this chat's address can't be read, so no subagent starts without it. */
export async function nativeChatSubagentFirstMessage(
  task: string,
  report: { target: RuntimeClientTarget; sessionId: string; label: string }
): Promise<string | null> {
  let address: string | null = null
  let failure: string | undefined
  try {
    address = await resolveStructuredSessionOrcaSessionId(report.target, report.sessionId)
  } catch (error) {
    failure = error instanceof Error ? error.message : undefined
  }
  if (address === null) {
    toast.error(
      translate(
        'components.native-chat.fork.subagent.addressFailed',
        'Couldn’t read this chat’s address, so the subagent couldn’t be told where to report back. Try again.'
      ),
      { description: failure }
    )
    return null
  }
  return `${task}\n\nWork on this on your own. When you are done, report what you did and found to the chat you were forked from.\n${agentReferenceNote(report.label, address)}`
}

/** Creates a fork's worktree nested under its source and says so; null (already reported) when it can't. */
export async function createNativeChatForkWorktree(input: {
  sourceWorktreeId: string
  /** The source as the window opened, so a later focus change never moves the fork or its branch. */
  source: NativeChatWorktreeForkSource | null
  base: NativeChatWorktreeForkBase
  agent: TuiAgent
  name?: string
  displayName?: string
}): Promise<string | null> {
  return (await createNativeChatForkWorktreeWithSetup(input))?.id ?? null
}

/** The created fork worktree with its host and the approved setup its creator runs. */
async function createNativeChatForkWorktreeWithSetup(
  input: Parameters<typeof createNativeChatForkWorktree>[0]
): Promise<{
  id: string
  hostId: ExecutionHostId | undefined
  setup: NonNullable<Awaited<ReturnType<typeof createForkWorktree>>>['setup']
} | null> {
  const worktree = input.source
  if (!worktree) {
    toast.error(
      translate(
        'components.native-chat.fork.worktree.notGit',
        'This chat’s workspace is not a git worktree, so it can’t fork into a new one.'
      )
    )
    return null
  }
  // The fork's tab can't open before its worktree exists, so this toast shows the step until then.
  const progress = toast.loading(
    translate(
      'components.native-chat.fork.worktree.creating',
      'Creating the worktree for the fork…'
    )
  )
  let created: Awaited<ReturnType<typeof createForkWorktree>>
  try {
    created = await createForkWorktree({
      sourceWorktreeId: input.sourceWorktreeId,
      ...(worktree.hostId ? { executionHostId: worktree.hostId } : {}),
      repoId: worktree.repoId,
      sourceName: worktree.displayName || (worktree.branch ?? ''),
      sourceDisplayName: worktree.displayName,
      ...(input.base === 'current' && worktree.branch ? { baseBranch: worktree.branch } : {}),
      ...(input.name ? { name: input.name } : {}),
      ...(input.displayName ? { displayName: input.displayName } : {}),
      agent: input.agent,
      source: 'chat_fork',
      nestUnderSource: true
    })
  } catch (error) {
    toast.error(
      translate(
        'components.native-chat.fork.worktree.createFailed',
        'Couldn’t create the worktree'
      ),
      { id: progress, description: error instanceof Error ? error.message : undefined }
    )
    return null
  }
  if (!created) {
    toast.dismiss(progress)
    return null
  }
  const forked = created.worktree
  toast.message(
    translate('components.native-chat.fork.worktree.created', 'Created {{name}}', {
      name: forked.displayName
    }),
    {
      id: progress,
      description: `${forked.path}${forked.branch ? ` · ${shortBranch(forked.branch)}` : ''}`
    }
  )
  // The same worktree ID can exist on another host, so the fork's own host is always named.
  return { id: forked.id, hostId: created.executionHostId ?? worktree.hostId, setup: created.setup }
}

/** Creates the fork's worktree, nested under its source, then opens the copied chat there.
 *  A subagent starts on its task in the background and you stay in this chat; the source is never touched. */
export async function runNativeChatWorktreeFork(input: {
  sourceWorktreeId: string
  /** The source as the window opened, so a later focus change never moves the fork or its branch. */
  source: NativeChatWorktreeForkSource | null
  base: NativeChatWorktreeForkBase
  agent: TuiAgent
  throughItemId: string
  request: NativeChatForkRowAction['request']
  name?: string
  displayName?: string
  mode?: NativeChatWorktreeForkMode
  /** Your message, left unsent in the fork's composer. */
  draft?: string
  /** The forked chat's name (not the worktree's). */
  chatName?: string
  /** With mode subagent: its task, and the chat it reports back to. */
  subagent?: { task: string; target: RuntimeClientTarget; sessionId: string; label: string }
}): Promise<boolean> {
  const subagent = input.mode === 'subagent' ? input.subagent : undefined
  // Read before the worktree exists, so a failed lookup leaves nothing behind.
  const question = subagent ? await nativeChatSubagentFirstMessage(subagent.task, subagent) : null
  if (subagent && question === null) {
    return false
  }
  const shownAtClick = useAppStore.getState().activeWorktreeId
  const createdFork = await createNativeChatForkWorktreeWithSetup(input)
  if (createdFork === null) {
    return false
  }
  const { id: createdId, hostId: destinationHostId, setup } = createdFork
  // Moves to the new worktree only if you're still where you forked from; its toast says when it's ready.
  if (!subagent && useAppStore.getState().activeWorktreeId === shownAtClick) {
    activateAndRevealWorktree(createdId, {
      sidebarRevealBehavior: 'auto',
      ...(destinationHostId ? { executionHostId: destinationHostId } : {}),
      ...(setup ? { setup } : {})
    })
  } else if (setup) {
    // A background subagent leaves you here, so its setup runs in a tab that is never shown.
    ensureWorktreeHasInitialTerminal(
      useAppStore.getState(),
      createdId,
      undefined,
      setup,
      undefined,
      undefined,
      {
        activateCreatedTabs: false,
        callerProvidesSurface: true,
        ...(destinationHostId ? { executionHostId: destinationHostId } : {})
      }
    )
    mountCreatedWorktreeStartupTabsInBackground(createdId)
  }
  const draft = subagent ? undefined : input.draft
  const side = question === null ? undefined : { question }
  const destination = { worktreeId: createdId }
  const outcome = input.chatName
    ? await input.request(input.throughItemId, side, destination, draft, input.chatName)
    : await input.request(input.throughItemId, side, destination, ...(draft ? [draft] : []))
  // The dialog closes either way, so a task that never went out stays copyable.
  const taskAction =
    subagent && (outcome === undefined || outcome.question === 'failed')
      ? {
          action: {
            label: translate('components.native-chat.fork.worktree.copyTask', 'Copy task'),
            onClick: () =>
              void copyClipboardText({
                text: subagent.task,
                failureMessage: translate(
                  'components.native-chat.fork.worktree.copyTaskFailed',
                  'Couldn’t copy the task'
                )
              })
          }
        }
      : undefined
  // A launch failure is already reported; a fork that never started says so here.
  if (outcome === undefined) {
    toast.error(
      translate(
        'components.native-chat.fork.worktree.forkNotStarted',
        'The worktree was created, but the chat could not be forked into it.'
      ),
      taskAction
    )
  } else if (taskAction) {
    toast.message(
      translate(
        'components.native-chat.fork.worktree.taskNotSent',
        'The subagent’s task wasn’t sent'
      ),
      taskAction
    )
  }
  // The worktree exists now, so the dialog is done: retrying would create a second one.
  return true
}
