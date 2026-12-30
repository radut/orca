import React, { useState } from 'react'
import { ChevronRight, Plus } from 'lucide-react'
import { useAppStoreEntry, useAppStoreKey } from '@/store/use-app-store-keys'
import { cn } from '@/lib/class-names'
import { Button } from '@/components/ui/button'
import { Collapse } from '@/components/ui/collapse'
import type {
  PortForwardEntry,
  UnrestoredPortForward
} from '../../../../../shared/remote-runtime/ssh/ssh-types'
import type { WorkspacePort } from '../../../../../shared/workspace/ports/workspace-ports'
import { useTranslate } from '@/i18n/use-translate'
import { SshForwardedPortRow } from './ssh-forwarded-port-row'
import { SshUnrestoredPortRow } from './ssh-unrestored-port-row'
import type { PortForwardDialogState } from './ssh-port-forward-dialog'
import { browserUrlForPortForwardEntry } from '@/lib/workspace-ports/workspace-port-urls'
import { portForwardOwnerKey, type PortForwardOwner } from './port-forward-owner'
import { openForwardedUrlInSystemBrowser } from '@/lib/workspace-ports/forwarded-url-system-browser-open'
import {
  createPortShareLink,
  revokePortShareLink,
  usePortShares
} from '@/lib/workspace-ports/port-share-actions'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'

// An SSH forward listens on this computer, so this computer's own host shares its local port.
const LOCAL_SHARE_TARGET: RuntimeClientTarget = { kind: 'local' }

const NO_FORWARDS: readonly PortForwardEntry[] = []
const NO_UNRESTORED: readonly UnrestoredPortForward[] = []

export function SshForwardedPortsSection({
  owner,
  pairedPorts,
  canAdd,
  onOpenDialog
}: {
  owner: PortForwardOwner
  pairedPorts?: readonly WorkspacePort[]
  /** The owner's connection can start a forward now. */
  canAdd: boolean
  onOpenDialog: (state: PortForwardDialogState) => void
}): React.JSX.Element {
  const t = useTranslate()
  const connectionId = portForwardOwnerKey(owner)
  const forwards = useAppStoreEntry(
    'portForwardsByConnection',
    connectionId,
    (entry) => entry ?? NO_FORWARDS
  )
  // Only SSH hosts save forwards across restarts, so only they have saved forwards that didn't start.
  const unrestored = useAppStoreKey(
    'unrestoredPortForwardsByConnection',
    (unrestoredPortForwardsByConnection) =>
      owner.kind === 'ssh'
        ? (unrestoredPortForwardsByConnection[connectionId] ?? NO_UNRESTORED)
        : NO_UNRESTORED
  )
  const count = forwards.length + unrestored.length
  const [collapsed, setCollapsed] = useState(false)
  const sharesSsh = owner.kind === 'ssh'
  const shares = usePortShares(
    sharesSsh && !collapsed && forwards.length > 0 ? LOCAL_SHARE_TARGET : null
  )

  return (
    <div className="px-3 pt-2" data-ssh-forwarded-ports="">
      <div className="mb-1 flex items-center gap-1">
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-1 text-left"
          onClick={() => setCollapsed((value) => !value)}
          aria-expanded={!collapsed}
        >
          <span className="min-w-0 truncate text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            {t('auto.components.right.sidebar.PortsPanel.ddbe58d74e', 'Forwarded')}
          </span>
          {count > 0 && (
            <span className="ml-1 shrink-0 text-[10px] text-muted-foreground/60">{count}</span>
          )}
          <ChevronRight
            size={12}
            className={cn(
              'shrink-0 text-muted-foreground transition-transform',
              !collapsed && 'rotate-90'
            )}
          />
        </button>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          disabled={!canAdd}
          onClick={() => onOpenDialog({ mode: 'add', owner, defaults: {} })}
        >
          <Plus />
          {t('auto.components.right.sidebar.PortsPanel.a103dae837', 'Add')}
        </Button>
      </div>
      <Collapse open={!collapsed}>
        {count > 0 ? (
          <div>
            {forwards.map((entry) => (
              <SshForwardedPortRow
                key={entry.id}
                owner={owner}
                entry={entry}
                onEdit={() => onOpenDialog({ mode: 'edit', owner, entry })}
                // Use the system browser: this forward listens locally, while Orca’s browser may run on another host.
                onOpenInBrowser={() =>
                  void openForwardedUrlInSystemBrowser(
                    browserUrlForPortForwardEntry(entry, pairedPorts),
                    entry,
                    owner.kind === 'ssh' ? 'ssh' : 'paired'
                  )
                }
                {...(sharesSsh
                  ? {
                      share: shares.find((share) => share.port === entry.localPort),
                      onShare: () => void createPortShareLink(LOCAL_SHARE_TARGET, entry.localPort),
                      onRevokeShare: () =>
                        void revokePortShareLink(LOCAL_SHARE_TARGET, entry.localPort)
                    }
                  : {})}
              />
            ))}
            {unrestored.map((forward) => (
              <SshUnrestoredPortRow
                key={`${forward.localPort}:${forward.remoteHost}:${forward.remotePort}`}
                targetId={connectionId}
                forward={forward}
              />
            ))}
          </div>
        ) : (
          <p className="py-1 text-xs text-muted-foreground">
            {t(
              'auto.components.right.sidebar.PortsPanel.04efd3dad4',
              'Forward a port to access remote services on your local machine.'
            )}
          </p>
        )}
      </Collapse>
    </div>
  )
}
