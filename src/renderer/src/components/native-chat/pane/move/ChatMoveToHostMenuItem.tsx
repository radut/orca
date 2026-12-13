import { useState } from 'react'
import { ArrowRightLeft } from 'lucide-react'
import { toast } from 'sonner'
import {
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger
} from '@/components/ui/dropdown-menu'
import {
  ContextMenuItem,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger
} from '@/components/ui/context-menu'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'
import { dispatchWorkspaceTabCommand } from '@/lib/workspace/tabs/workspace-tab-commands'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { getRuntimeTargetForWorktreeOwner } from '@/lib/files/access/file-owner-runtime-target'
import { useBoundedHostRows } from '@/components/host-picker/use-bounded-host-rows'
import { HostListSearchField } from '@/components/host-picker/HostListSearchField'
import { HostListOverflowNote } from '@/components/host-picker/HostListOverflowNote'
import {
  readWorkerDockMoveTargets,
  type WorkerDockMoveTarget
} from '../../tools/tasks/dock/worker-dock-move'
import { useAppStoreKey } from '@/store/use-app-store-keys'

const HERE = 'here'
const LOCAL = { kind: 'local' } as const

/** The chat a move carries: a native chat, or a terminal pane running Claude or Codex. */
export type ChatMoveSource =
  | { kind: 'chat'; sessionId: string }
  | { kind: 'terminal'; paneKey: string; worktreeId: string }

/**
 * "Move to host…": this Orca seals the chat where it runs, rebuilds its worktree on the chosen
 * host and resumes the conversation there. Part of the worker fleet: absent while its switch is off.
 */
const MENU_PARTS = {
  dropdown: {
    Sub: DropdownMenuSub,
    Trigger: DropdownMenuSubTrigger,
    Content: DropdownMenuSubContent,
    Item: DropdownMenuItem
  },
  context: {
    Sub: ContextMenuSub,
    Trigger: ContextMenuSubTrigger,
    Content: ContextMenuSubContent,
    Item: ContextMenuItem
  }
} as const

type MenuKind = keyof typeof MENU_PARTS

export function ChatMoveToHostMenuItem({
  source,
  worktreeId,
  menuKind = 'dropdown',
  tabId,
  onMoved
}: {
  source: ChatMoveSource
  worktreeId: string
  menuKind?: MenuKind
  /** The chat's tab here, closed once the chat runs on the target. */
  tabId?: string
  /** The chat left: its tab closes on every client; this is for the menu's own follow-up. */
  onMoved?: () => void
}): React.JSX.Element | null {
  const { Sub, Trigger, Content, Item } = MENU_PARTS[menuKind]
  const t = useTranslate()
  const fleetOn = useAppStoreKey(
    'settings',
    (settings) => settings?.experimentalWorkerFleet === true
  )
  // The paired server the chat runs on; null when it runs on this computer.
  const from = useAppStore((s) => {
    const owner = getRuntimeTargetForWorktreeOwner(s, worktreeId)
    return owner?.kind === 'environment' ? owner.environmentId : null
  })
  const [targets, setTargets] = useState<WorkerDockMoveTarget[] | null>(null)
  if (!fleetOn) {
    return null
  }
  const load = async (): Promise<void> => {
    try {
      // This Orca coordinates every move: it is paired with the chat's host and the target.
      const all = readWorkerDockMoveTargets(
        await callRuntimeRpc(LOCAL, 'orchestration.workerMoveTargets', {})
      )
      setTargets(all.filter((target) => target.id !== (from ?? HERE)))
    } catch {
      setTargets([])
    }
  }
  const move = async (target: WorkerDockMoveTarget): Promise<void> => {
    const name = target.name ?? t('components.native-chat.move.thisComputer', 'this computer')
    const pending = toast.loading(
      t('components.native-chat.move.moving', 'Moving the chat to {{name}}…', { name })
    )
    try {
      await callRuntimeRpc(LOCAL, 'orchestration.chatMove', {
        source,
        ...(from ? { from } : {}),
        to: target.id
      })
      toast.success(t('components.native-chat.move.moved', 'Chat moved to {{name}}', { name }), {
        id: pending
      })
      if (tabId) {
        dispatchWorkspaceTabCommand({ type: 'close', target: { kind: 'tab', worktreeId, tabId } })
      }
      onMoved?.()
    } catch (error) {
      toast.error(
        t('components.native-chat.move.failed', 'The chat was not moved: {{reason}}', {
          reason: error instanceof Error ? error.message : String(error)
        }),
        { id: pending }
      )
    }
  }
  return (
    <Sub
      onOpenChange={(open) => {
        if (open && targets === null) {
          void load()
        }
      }}
    >
      <Trigger>
        <ArrowRightLeft />
        {t('components.native-chat.move.moveToHost', 'Move to host…')}
      </Trigger>
      <Content>
        {targets === null ? (
          <Item disabled>{t('components.native-chat.move.loading', 'Loading hosts…')}</Item>
        ) : targets.length === 0 ? (
          <Item disabled>
            {t('components.native-chat.move.noHosts', 'No paired host to move to')}
          </Item>
        ) : (
          <ChatMoveHostRows
            Item={Item}
            choices={targets}
            here={t('components.native-chat.move.thisComputer', 'this computer')}
            onPick={(choice) => void move(choice)}
          />
        )}
      </Content>
    </Sub>
  )
}

/** The paired computers, bounded and searchable like every host list. */
function ChatMoveHostRows({
  Item,
  choices,
  here,
  onPick
}: {
  Item: (typeof MENU_PARTS)[MenuKind]['Item']
  choices: readonly WorkerDockMoveTarget[]
  here: string
  onPick: (choice: WorkerDockMoveTarget) => void
}): React.JSX.Element {
  const rows = useBoundedHostRows(
    choices.map((choice) => ({ id: choice.id, label: choice.name ?? here, choice }))
  )
  return (
    <>
      {rows.searchable ? (
        <HostListSearchField value={rows.query} onChange={rows.setQuery} inMenu />
      ) : null}
      {rows.shown.map((row) => (
        <Item key={row.id} onSelect={() => onPick(row.choice)}>
          {row.label}
        </Item>
      ))}
      <HostListOverflowNote hiddenCount={rows.hiddenCount} />
    </>
  )
}
