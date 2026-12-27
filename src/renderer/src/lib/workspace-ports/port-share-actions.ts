import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { readIpcErrorMessage } from '@/runtime/errors/ipc-error'
import { copyClipboardText } from '@/lib/clipboard/copy-clipboard-text'
import { openServerLoopbackInSystemBrowser } from './server-port-forward-open'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { PortShare } from '../../../../shared/workspace/ports/port-share-link'

const PORT_SHARES_CHANGED = 'orca:port-shares-changed'
const NO_SHARES: readonly PortShare[] = []

export function formatPortShareExpiry(expiresAt: number): string {
  return new Date(expiresAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

function announceChanged(): void {
  window.dispatchEvent(new Event(PORT_SHARES_CHANGED))
}

export async function revokePortShareLink(
  target: RuntimeClientTarget,
  port: number
): Promise<void> {
  try {
    await callRuntimeRpc(target, 'workspacePorts.revokeShare', { port })
    toast.success(
      translate('workspacePorts.share.revoked', 'Stopped sharing port {{port}}', { port })
    )
  } catch (error) {
    toast.error(
      translate('workspacePorts.share.revokeFailed', "Couldn't stop sharing port {{port}}", {
        port
      }),
      { description: readIpcErrorMessage(error) }
    )
  }
  announceChanged()
}

/** Shares a host port and copies its link; the link works for paired desktops and teammates only. */
export async function createPortShareLink(
  target: RuntimeClientTarget,
  port: number
): Promise<void> {
  let share: PortShare
  try {
    share = await callRuntimeRpc<PortShare>(target, 'workspacePorts.share', { port })
  } catch (error) {
    toast.error(
      translate('workspacePorts.share.failed', "Couldn't share port {{port}}", { port }),
      { description: readIpcErrorMessage(error) }
    )
    return
  }
  announceChanged()
  const copied = await copyClipboardText({
    text: share.link,
    failureMessage: translate('browser.grabToast.copyFailed', "Couldn't copy")
  })
  if (!copied) {
    return
  }
  toast.success(
    translate('workspacePorts.share.copied', 'Copied a share link for port {{port}}', { port }),
    {
      description: translate(
        'workspacePorts.share.copiedDetail',
        'Paired desktops and teammates can open it until {{time}}.',
        { time: formatPortShareExpiry(share.expiresAt) }
      ),
      action: {
        label: translate('workspacePorts.share.revoke', 'Stop Sharing'),
        onClick: () => void revokePortShareLink(target, port)
      }
    }
  )
}

/** The target host's live shares, kept current while mounted; empty where the host has none or is older. */
export function usePortShares(target: RuntimeClientTarget | null): readonly PortShare[] {
  const [shares, setShares] = useState<readonly PortShare[]>(NO_SHARES)
  const environmentId = target?.kind === 'environment' ? target.environmentId : null
  const hasTarget = target !== null
  const load = useCallback(() => {
    if (!hasTarget) {
      setShares(NO_SHARES)
      return
    }
    const resolved: RuntimeClientTarget = environmentId
      ? { kind: 'environment', environmentId }
      : { kind: 'local' }
    callRuntimeRpc<PortShare[]>(resolved, 'workspacePorts.listShares', undefined, {
      background: true
    }).then(
      (next) => setShares(next.length > 0 ? next : NO_SHARES),
      () => setShares(NO_SHARES)
    )
  }, [environmentId, hasTarget])
  useEffect(() => {
    load()
    window.addEventListener(PORT_SHARES_CHANGED, load)
    return () => window.removeEventListener(PORT_SHARES_CHANGED, load)
  }, [load])
  useEffect(() => {
    if (shares.length === 0) {
      return
    }
    // Drop a share from view the moment it expires; the host has already closed it.
    const next = Math.min(...shares.map((share) => share.expiresAt))
    const timer = setTimeout(load, Math.max(0, next - Date.now()) + 1_000)
    return () => clearTimeout(timer)
  }, [load, shares])
  return shares
}

/** Opens a port share link through this desktop's forward of the host's port. */
export async function openPortShareLink(port: number, environmentId: string | null): Promise<void> {
  if (!environmentId) {
    toast.error(
      translate('workspacePorts.share.unknownHost', "Couldn't open the shared port {{port}}", {
        port
      }),
      {
        description: translate(
          'workspacePorts.share.unknownHostDetail',
          'This computer is not paired with the host that shared it, and no agent on it is shared with you.'
        )
      }
    )
    return
  }
  await openServerLoopbackInSystemBrowser(`http://localhost:${port}/`, environmentId, null)
}
