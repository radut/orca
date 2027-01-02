import { stat } from 'node:fs/promises'
import path from 'node:path'
import { isLocalHookConnectionId } from '#shared/agent-hook-listener/transport/wsl-hook-relay-contract'
import type { AgentStatusIpcPayload } from '#shared/agent-status/contracts/agent-status-ipc-payload'
import { withTimeout } from '#shared/concurrency/promise-timeout-fallback'
import { englishTranslate } from '#shared/i18n/english-translate'
import { formatFileSize } from '#shared/text/format-bytes'
import { parseWorkspaceKey } from '#shared/workspace/identity/workspace-scope'
import { splitWorktreeIdForFilesystem } from '#shared/worktree/id'
import { statDisk } from '../../perf-notices/perf-notice-signals'
import { wslDistroForPath } from '../../wsl/filesystem/wsl-unc-access-gate'
import { getRuntimeDesktopSurface } from '../construction/runtime-desktop-surface'
import type { RuntimeParts } from '../parts/runtime-part-list'
import { readTerminalAgentWorkspaceLabels } from '../push/notifications/terminal-agent-workspace-labels'
import { newDiskFillVolume, recordDiskFillSample, type DiskFillAlert } from './disk-fill-decision'

const CHECK_INTERVAL_MS = 30_000
const PROBE_DEADLINE_MS = 5_000
/** Each hung probe holds a libuv thread; past this many, wait for them instead of starting more. */
const MAX_HUNG_PROBES = 2

const COPY = {
  lowTitle: 'Disk almost full',
  dropTitle: 'Disk filling up fast',
  body: '{{free}} free, down {{drop}} in the last 5 minutes. Agents working here: {{workspaces}}.',
  lowBody: '{{free}} free. Agents working here: {{workspaces}}.'
} as const

type Busy = { worktreeId: string; paneKey: string; path: string }

function noticeText(code: keyof typeof COPY, values: Record<string, string> = {}): string {
  const translate = getRuntimeDesktopSurface().translateNotification
  return translate
    ? translate(`notifications.diskFill.${code}`, COPY[code], values)
    : englishTranslate(code, COPY[code], values)
}

function workspacePath(parts: RuntimeParts, worktreeId: string): string | null {
  const scope = parseWorkspaceKey(worktreeId)
  const found =
    scope?.type === 'folder'
      ? parts.host.store
          ?.getFolderWorkspaces()
          .find((folder) => folder.id === scope.folderWorkspaceId)?.folderPath
      : splitWorktreeIdForFilesystem(worktreeId)?.worktreePath
  // Why: WSL paths belong to the distro's own runtime; reading them here can wake it.
  return found && path.isAbsolute(found) && !wslDistroForPath(found) ? found : null
}

/** Workspaces on this host with an agent mid-turn, one pane each for the click target. */
function busyWorkspaces(parts: RuntimeParts, rows: readonly AgentStatusIpcPayload[]): Busy[] {
  const busy = new Map<string, Busy>()
  for (const row of rows) {
    if (
      row.state !== 'working' ||
      !row.worktreeId ||
      row.restoredUnconfirmed ||
      busy.has(row.worktreeId) ||
      (row.connectionId != null && !isLocalHookConnectionId(row.connectionId))
    ) {
      continue
    }
    const where = workspacePath(parts, row.worktreeId)
    if (where) {
      busy.set(row.worktreeId, { worktreeId: row.worktreeId, paneKey: row.paneKey, path: where })
    }
  }
  return [...busy.values()]
}

/**
 * While an agent works here, reads the free space of each volume holding a busy workspace and
 * raises one attention notice per episode when it runs low or drops fast. It never stops anything.
 */
export function startDiskFillGuard(parts: RuntimeParts): void {
  const { host, catalog, events } = parts
  const readRows = host.getAgentStatusSnapshotFn
  if (!readRows) {
    return
  }
  const volumes = new Map<string, ReturnType<typeof newDiskFillVolume>>()
  const hung = new Set<string>()
  let timer: ReturnType<typeof setInterval> | null = null
  let ticking = false

  const probe = async <T>(key: string, read: Promise<T>): Promise<T | null> => {
    hung.add(key)
    void read.finally(() => hung.delete(key)).catch(() => {})
    return withTimeout(read, PROBE_DEADLINE_MS, null)
  }

  const notify = (device: string, alert: DiskFillAlert, onVolume: Busy[]): void => {
    const audible = onVolume.filter(
      (item) => !catalog.isWorkspaceNotificationMuted(item.worktreeId)
    )
    const first = audible[0]
    if (!first) {
      return
    }
    const store = host.store
    const listed = catalog.resolvedWorktrees.peek()?.worktrees
    const workspaces = audible
      .map(
        (item) =>
          readTerminalAgentWorkspaceLabels(store, listed, item.worktreeId, path.basename(item.path))
            .worktreeLabel
      )
      .join(', ')
    const free = formatFileSize(alert.freeBytes, 'down')
    const drop = formatFileSize(alert.dropBytes, 'down')
    events.mobileNotifications.dispatchOwnerNotice(
      {
        id: `disk-fill:${device}:${alert.reason}`,
        title: noticeText(alert.reason === 'low' ? 'lowTitle' : 'dropTitle'),
        body:
          alert.dropBytes >= 1024 ** 3
            ? noticeText('body', { free, drop, workspaces })
            : noticeText('lowBody', { free, workspaces }),
        worktreeId: first.worktreeId,
        paneKey: first.paneKey
      },
      store?.getSettings().notifications
    )
  }

  const tick = async (): Promise<void> => {
    const busy = busyWorkspaces(parts, readRows())
    if (busy.length === 0) {
      stop()
      return
    }
    if (ticking) {
      return
    }
    ticking = true
    try {
      const byDevice = new Map<string, Busy[]>()
      for (const item of busy) {
        if (hung.has(item.path) || hung.size >= MAX_HUNG_PROBES) {
          continue
        }
        const info = await probe(item.path, stat(item.path))
        if (info) {
          const key = String(info.dev)
          byDevice.set(key, [...(byDevice.get(key) ?? []), item])
        }
      }
      for (const [device, onVolume] of byDevice) {
        const anchor = onVolume[0].path
        if (hung.has(anchor) || hung.size >= MAX_HUNG_PROBES) {
          continue
        }
        const disk = await probe(anchor, statDisk(anchor))
        if (!disk || disk.totalBytes <= 0) {
          continue
        }
        let volume = volumes.get(device)
        if (!volume) {
          volume = newDiskFillVolume()
          volumes.set(device, volume)
        }
        const alert = recordDiskFillSample(volume, disk.freeBytes, Date.now())
        if (alert) {
          notify(device, alert, onVolume)
        }
      }
    } finally {
      ticking = false
    }
  }

  const stop = (): void => {
    if (timer) {
      clearInterval(timer)
      timer = null
    }
    // Why: a drop is measured over continuous work; an alerted episode stays until space recovers.
    for (const volume of volumes.values()) {
      volume.samples = []
    }
  }

  host.subscribeAgentStatusRowChanges?.(() => {
    if (timer || busyWorkspaces(parts, readRows()).length === 0) {
      return
    }
    timer = setInterval(() => void tick(), CHECK_INTERVAL_MS)
    timer.unref?.()
    void tick()
  })
}
