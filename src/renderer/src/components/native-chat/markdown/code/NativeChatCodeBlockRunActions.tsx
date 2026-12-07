// @protected-copy: preserve code controls used by approval prompts.
import React, { useState } from 'react'
import { Ellipsis, Play } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { DialogCancel } from '@/components/ui/dialog-parts'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store/index'
import { getRuntimeEnvironmentDisplayName } from '@/store/repos/owner-routing'
import { findWorktreeById } from '@/store/github/refresh/worktree-refresh'
import { selectFolderWorkspaces } from '@/store/workspaces/catalog/workspace-record-fields'
import { folderWorkspaceKey } from '../../../../../../shared/workspace/identity/workspace-scope'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'

const ACTION_BUTTON =
  'flex size-6 shrink-0 items-center justify-center rounded-md text-chat-foreground-faint transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50'

export function NativeChatCodeRunButton({
  running,
  onRun
}: {
  running: boolean
  onRun: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const label = t('components.native-chat.runInTerminal', 'Run')
  return (
    <button
      type="button"
      onClick={onRun}
      disabled={running}
      aria-label={label}
      title={label}
      className={ACTION_BUTTON}
    >
      <Play className="size-3.5" />
    </button>
  )
}

/** Play on a host whose Orca can't run blocks yet: says where to update instead of hiding. */
export function NativeChatCodeRunUpdateButton({ host }: { host: string }): React.JSX.Element {
  const t = useTranslate()
  const label = t('components.native-chat.runUpdateHost', 'Update Orca on {{host}} to run this', {
    host
  })
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {/* aria-disabled, not disabled: a disabled button gets no hover, so its reason never shows. */}
        <button
          type="button"
          aria-disabled
          aria-label={label}
          className={`${ACTION_BUTTON} opacity-50`}
        >
          <Play className="size-3.5" />
        </button>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={4}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}

const FOLDER_PREFIX = folderWorkspaceKey('')

/** The folder a block runs in, as its path when this window knows it, else its id. */
function useRunFolder(worktreeId: string): string {
  return useAppStore((state) => {
    if (worktreeId.startsWith(FOLDER_PREFIX)) {
      const id = worktreeId.slice(FOLDER_PREFIX.length)
      return (
        selectFolderWorkspaces(state).find((folder) => folder.id === id)?.folderPath ?? worktreeId
      )
    }
    return findWorktreeById(state, worktreeId)?.path ?? worktreeId
  })
}

function useRunHostName(host: RuntimeClientTarget): string | null {
  return useAppStore((state) =>
    host.kind === 'environment' ? getRuntimeEnvironmentDisplayName(state, host.environmentId) : null
  )
}

/** An unlabeled block that reads like commands: running it is a menu choice, never its Play, and
 *  it asks first, showing the script and where it runs, since the block may not be commands. */
export function NativeChatCodeRunAsShellMenu({
  running,
  script,
  host,
  worktreeId,
  onRun
}: {
  running: boolean
  script: string
  host: RuntimeClientTarget
  worktreeId: string
  onRun: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [confirming, setConfirming] = useState(false)
  const folder = useRunFolder(worktreeId)
  const hostName = useRunHostName(host)
  const label = t('components.native-chat.codeBlockMore', 'More actions')
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" aria-label={label} title={label} className={ACTION_BUTTON}>
            <Ellipsis className="size-3.5" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem disabled={running} onSelect={() => setConfirming(true)}>
            <Play className="size-3.5" />
            {t('components.native-chat.runAsShell', 'Run as shell')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent size="confirm" initialFocus="cancel">
          <DialogHeader>
            <DialogTitle>
              {t('components.native-chat.runAsShellTitle', 'Run this block as shell commands?')}
            </DialogTitle>
            <DialogDescription className="[overflow-wrap:anywhere]">
              {hostName
                ? t(
                    'components.native-chat.runAsShellWhereHost',
                    'Runs in {{folder}} on {{host}}.',
                    {
                      folder,
                      host: hostName
                    }
                  )
                : t(
                    'components.native-chat.runAsShellWhere',
                    'Runs in {{folder}} on this computer.',
                    {
                      folder
                    }
                  )}
            </DialogDescription>
          </DialogHeader>
          <pre className="scrollbar-sleek max-h-60 overflow-auto rounded-md border border-chat-code-border bg-chat-code-surface p-3 font-mono text-chat-code whitespace-pre-wrap [overflow-wrap:anywhere] text-chat-code-foreground">
            {script}
          </pre>
          <DialogFooter>
            <DialogCancel />
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setConfirming(false)
                onRun()
              }}
            >
              {t('components.native-chat.runAsShellConfirm', 'Run')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
