import { Suspense, useEffect, useRef, useState } from 'react'
import { isPairedWebClientWindow } from '@/app-shell/chrome/desktop-window-chrome'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { useBotWorkIntroDue } from '@/components/bot-work-intro/BotWorkIntroHost'
import {
  sidebarSectionsIntroBlocked,
  SIDEBAR_SECTIONS_INTRO_BLOCKERS,
  sidebarSectionsIntroDue
} from '@/components/sidebar/sections-intro/sidebar-sections-intro-due'
import { useUnifiedIntroShowing } from '@/components/sidebar/unified-intro/launcher-intro'
import { readBots } from '@/lib/bot-catalog'
import { openBotSettingsPage } from '@/lib/bots/settings/bot-settings-open'
import { botSettingsKey, leaveBotSettingsPanelThen } from '@/lib/bots/settings/bot-settings-place'
import {
  takeAnnouncementSession,
  useAnnouncementSessionFree
} from '@/lib/notifications/announcement-session-turn'
import { useNotificationCardStackOccupied } from '@/lib/notifications/notification-card-layout-vars'
import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { appStoreActions } from '@/store/actions'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import { LOCAL_EXECUTION_HOST_ID } from '#shared/execution-host/execution-host'
import {
  COORDINATOR_HOST_ID,
  type RegisteredHost
} from '#shared/orchestration/hosts/host-registry-contract'

const FleetRunsOnIntroCard = lazy(() =>
  import('./FleetRunsOnIntroCard').then((module) => ({ default: module.FleetRunsOnIntroCard }))
)

// Until a host joins, the registry is read again now and then.
const RECHECK_MS = 5 * 60_000

/** A host other than this one that placement may give a bot's run now. */
function takesRuns(host: RegisteredHost): boolean {
  return (
    host.environmentId !== COORDINATOR_HOST_ID &&
    (host.fleetRole === undefined || host.fleetRole === 'worker') &&
    host.trust !== 'none' &&
    !host.draining &&
    (host.leaseState === null || host.leaseState === 'live')
  )
}

/** Whether this computer's fleet is on with another host ready; read only while `ask`. */
function useFleetHostReady(ask: boolean): boolean {
  const fleetOn = useAppStoreKey(
    'settings',
    (settings) => settings?.experimentalWorkerFleet === true
  )
  const [ready, setReady] = useState(false)
  const reading = fleetOn && ask && !ready
  useEffect(() => {
    if (!reading) {
      return
    }
    let live = true
    const read = (): void => {
      callRuntimeRpc({ kind: 'local' }, 'orchestration.hostList', {}, { background: true })
        .then((result) => {
          if (live && result.hosts.some(takesRuns)) {
            setReady(true)
          }
        })
        .catch(() => {
          // An Orca that cannot answer now is asked again at the next check.
        })
    }
    read()
    const stop = installWindowVisibilityInterval({
      run: read,
      intervalMs: RECHECK_MS,
      slowWhileUnfocused: true
    })
    return () => {
      live = false
      stop()
    }
  }, [reading])
  return fleetOn && ready
}

/** The bot whose Runs on the card opens: this computer's first own bot, as the fleet is this computer's. */
function runsOnBot(): ReturnType<typeof readBots>[number] | undefined {
  return readBots().find((bot) => bot.hostId === LOCAL_EXECUTION_HOST_ID && !bot.shareViewer)
}

/** The one-time card on a bot's Runs on; mounted once in the main window. It waits for the Bots card,
 *  which takes a session of its own, and for the notices already there or due. */
export function FleetRunsOnIntroHost({
  onboarded,
  noticeDue
}: {
  onboarded: boolean
  /** Another card is about to open in the stack. */
  noticeDue: boolean
}): React.JSX.Element | null {
  const seen = useAppStoreKey('fleetRunsOnIntroSeen')
  const [hadTurn, setHadTurn] = useState(false)
  const stackOccupied = useNotificationCardStackOccupied()
  const unifiedIntro = useUnifiedIntroShowing()
  const sessionFree = useAnnouncementSessionFree('fleet')
  const botIntroDue = useBotWorkIntroDue()
  const blocked = useAppStoreFields(
    [...SIDEBAR_SECTIONS_INTRO_BLOCKERS, 'settings'],
    (state) =>
      sidebarSectionsIntroBlocked(state) ||
      sidebarSectionsIntroDue(state.settings) ||
      state.activeView === 'settings'
  )
  const asking = !seen && sessionFree && !isPairedWebClientWindow()
  const hostReady = useFleetHostReady(asking)
  const openingSettings = useRef(false)
  const open =
    asking &&
    hostReady &&
    onboarded &&
    !unifiedIntro &&
    !blocked &&
    (hadTurn || !(botIntroDue || noticeDue || stackOccupied))
  if (open && !hadTurn) {
    setHadTurn(true)
  }
  useEffect(() => {
    if (hadTurn) {
      takeAnnouncementSession('fleet')
    }
  }, [hadTurn])
  if (!open) {
    return null
  }
  const close = (): void => appStoreActions.markFleetRunsOnIntroSeen()
  const openSettings = (): void => {
    if (openingSettings.current) {
      return
    }
    openingSettings.current = true
    const bot = runsOnBot()
    void leaveBotSettingsPanelThen(() => {
      if (bot) {
        openBotSettingsPage(botSettingsKey(bot), 'runsOn')
        return
      }
      appStoreActions.openSettingsTarget({ pane: 'bots', repoId: null })
      appStoreActions.openSettingsPage()
    })
      .then((left) => {
        if (left) {
          close()
        }
      })
      .finally(() => {
        openingSettings.current = false
      })
  }
  return (
    <Suspense fallback={null}>
      <FleetRunsOnIntroCard onDismiss={close} onOpenSettings={openSettings} />
    </Suspense>
  )
}
