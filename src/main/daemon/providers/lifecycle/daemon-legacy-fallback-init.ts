import { rebindLocalProviderListeners } from '../../../ipc/pty/provider/listener-lifecycle'
import { getLocalPtyProvider } from '../../../providers/pty/registry'
import { releaseDaemonAdoptionLease } from '../../launch/daemon-endpoint-adoption'
import {
  clearSeveredDaemon,
  getSeveredDaemon,
  installSeveredDaemonController
} from './daemon-host-image-state'
import { createLegacyDaemonAdapters } from '../routing/daemon-legacy-adapters'
import {
  discoverNewerProtocolHolds,
  isHoldingForNewerProtocolDaemon
} from '../routing/daemon-newer-protocol-hold'
import { installDaemonProvider } from './daemon-provider-state'
import type { DaemonPtyAdapter } from '../adapter/daemon-pty-adapter'
import {
  getDaemonPidPath,
  getDaemonSocketPath,
  getDaemonTokenPath,
  type DaemonConnectionInfo,
  type DaemonProcessHandle,
  type DaemonSpawner
} from '../../launch/daemon-spawner'
import { getDaemonHistoryDir } from '../../launch/daemon-launch-paths'
import { checkDaemonHealth } from '../../health/daemon-health'
import { createCurrentDaemonAdapter } from './daemon-current-adapter'
import { DegradedDaemonPtyProvider } from '../routing/degraded-daemon-pty-provider'
import type { DaemonSpawnProbeVerdict } from '../routing/degraded-daemon-fresh-spawn-routing'
import {
  createSeveredDaemonController,
  hasSeveredDaemonBeenReplaced
} from './daemon-severed-restart'

// A severed daemon can pass health checks; require a new incarnation before routing fresh terminals.
export function probeCurrentDaemonCanSpawn(
  info: DaemonConnectionInfo,
  runtimeDir: string,
  quarantine: DaemonProcessHandle['quarantine']
): () => Promise<DaemonSpawnProbeVerdict> {
  return async () => {
    const health = await checkDaemonHealth(info.socketPath, info.tokenPath)
    if (health === 'unreachable') {
      return health
    }
    return health === 'healthy' &&
      (quarantine !== 'host-image-severed' ||
        hasSeveredDaemonBeenReplaced(getDaemonPidPath(runtimeDir)))
      ? 'healthy'
      : 'cannot-spawn'
  }
}

export type LegacyFallbackScope = {
  runtimeDir: string
  newSpawner: DaemonSpawner
  isCanceled: () => boolean
  manualRestart?: boolean
}

/** The current daemon that started but could not take its lease; absent when it never started. */
export type CurrentDaemonAttempt = {
  adapter: DaemonPtyAdapter
  info: DaemonConnectionInfo
  quarantine: DaemonProcessHandle['quarantine']
}

/** Installs the legacy fallback for a failed current daemon; a manual restart reports the failure instead. */
export async function fallBackToLegacyDaemons(
  scope: LegacyFallbackScope,
  error: unknown,
  current?: CurrentDaemonAttempt
): Promise<boolean> {
  if (scope.manualRestart) {
    throw error
  }
  const { runtimeDir, newSpawner } = scope
  const info = current?.info ?? {
    socketPath: getDaemonSocketPath(runtimeDir),
    tokenPath: getDaemonTokenPath(runtimeDir)
  }
  const quarantine = current
    ? current.quarantine
    : (newSpawner.getHandle()?.quarantine ??
      (getSeveredDaemon() ? ('host-image-severed' as const) : undefined))
  return tryInstallLegacyFallbackOnCurrentFailure({
    error,
    isCanceled: scope.isCanceled,
    runtimeDir,
    newSpawner,
    newAdapter:
      current?.adapter ??
      createCurrentDaemonAdapter(newSpawner, info, runtimeDir, getDaemonHistoryDir()),
    quarantine,
    probeCurrentDaemonSpawn: probeCurrentDaemonCanSpawn(info, runtimeDir, quarantine)
  })
}

export type TryInstallLegacyFallbackOnCurrentFailureInput = {
  error: unknown
  isCanceled: () => boolean
  runtimeDir: string
  newSpawner: DaemonSpawner
  newAdapter: DaemonPtyAdapter
  quarantine?: DaemonProcessHandle['quarantine']
  probeCurrentDaemonSpawn: () => Promise<DaemonSpawnProbeVerdict>
}

/** Keeps live legacy daemon sessions when the current daemon cannot start or take its lease; false when canceled. */
export async function tryInstallLegacyFallbackOnCurrentFailure(
  input: TryInstallLegacyFallbackOnCurrentFailureInput
): Promise<boolean> {
  releaseDaemonAdoptionLease(input.newSpawner.getHandle())
  await input.newAdapter.disconnectOnly().catch(() => {
    input.newAdapter.dispose()
  })
  if (input.isCanceled()) {
    throw input.error
  }
  const [legacyAdapters] = await Promise.all([
    createLegacyDaemonAdapters(input.runtimeDir),
    discoverNewerProtocolHolds(input.runtimeDir)
  ])
  if (legacyAdapters.length === 0 && !isHoldingForNewerProtocolDaemon()) {
    throw input.error
  }
  console.warn(
    '[daemon] Current daemon unavailable; adopting legacy daemon sessions with local fresh spawns',
    input.error
  )
  const degradedProvider = new DegradedDaemonPtyProvider({
    current: input.newAdapter,
    legacy: legacyAdapters,
    fallback: getLocalPtyProvider(),
    currentAvailable: false,
    probeCurrentDaemonSpawn: async () => {
      const verdict = await input.probeCurrentDaemonSpawn()
      if (verdict === 'healthy') {
        input.newAdapter.rearmAfterDisconnectOnly()
      }
      return verdict
    }
  })
  try {
    await degradedProvider.discoverDaemonSessions()
  } catch (discoveryError) {
    await degradedProvider.disconnectOnly().catch(() => {})
    throw new AggregateError([input.error, discoveryError], 'Legacy daemon fallback failed')
  }
  if (input.isCanceled()) {
    await degradedProvider.disconnectOnly()
    return false
  }
  installDaemonProvider(input.newSpawner, degradedProvider)
  installSeveredDaemonController(createSeveredDaemonController())
  if (input.quarantine !== 'host-image-severed') {
    clearSeveredDaemon()
  }
  rebindLocalProviderListeners()
  return true
}
