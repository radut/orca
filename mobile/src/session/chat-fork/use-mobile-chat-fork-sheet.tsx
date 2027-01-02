import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { Platform } from 'react-native'
import type { TuiAgent } from '#shared/agent-launch/catalog/tui-agent'
import { isTuiAgent } from '#shared/agent-launch/catalog/tui-agent-config'
import { TUI_AGENT_DISPLAY_NAMES } from '#shared/agent-launch/catalog/tui-agent-display-names'
import type { StructuredAgentSessionForkSource } from '#shared/agent-session/lifecycle/operations/structured-agent-session-create'
import type { ExecutionHostId } from '#shared/execution-host/execution-host'
import type { NativeChatMessage } from '#shared/native-chat/native-chat-types'
import { useRpcClientContext } from '../../transport/connection/client-context'
import type { MobileNativeChatFork } from '../native-chat/history/mobile-native-chat-fork-contract'
import { resolveMobileNativeChatSessionId } from '../native-chat/conversation/mobile-native-chat-eligibility'
import { useOpenMobileSession } from '../use-open-mobile-session'
import { chatForkCopy } from './chat-fork-copy'
import { runChatFork, type ChatForkRunDeps, type ChatForkRunTarget } from './chat-fork-run'
import type { ChatForkPreset } from './chat-fork-selection'
import {
  chatForkRecapOf,
  chatForkSheetSource,
  type ChatForkController
} from './chat-fork-sheet-source'
import { useChatForkShellHandoff } from './use-chat-fork-shell-handoff'
import { MobileChatForkSheet } from './MobileChatForkSheet'

const SHEET_CLOSE_FALLBACK_MS = 1_000

type SheetRequest = { message: NativeChatMessage; preset: ChatForkPreset; visible: boolean }

/** The open chat's Fork sheet: which response it forks from, and the run its Fork button starts. */
export function useMobileChatForkSheet(input: {
  fork: MobileNativeChatFork
  controller: ChatForkController
  /** Read at the press: the controller is rebuilt each render. */
  latestController: RefObject<ChatForkController>
  createFork: ChatForkRunDeps['createFork']
  createWorktreeFork: ChatForkRunDeps['createWorktreeFork']
  executionHost: ExecutionHostId | undefined
}): {
  open: (message: NativeChatMessage, preset?: ChatForkPreset) => void
  sheet: React.JSX.Element | null
} {
  const { fork, latestController, createFork, createWorktreeFork, executionHost } = input
  const [request, setRequest] = useState<SheetRequest | null>(null)
  const busyRef = useRef(false)
  const sheetClosed = useRef<(() => void) | null>(null)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const ctx = useRpcClientContext()
  const openMobileSession = useOpenMobileSession()
  const close = useCallback(
    () => setRequest((current) => (current ? { ...current, visible: false } : null)),
    []
  )
  const acquireHost = useCallback(
    (hostId: string) => {
      const acquisition = {}
      const client = ctx.acquire(hostId, acquisition)
      return { client, release: () => ctx.release(hostId, acquisition) }
    },
    [ctx]
  )
  /** Runs a fork the sheet chose on this chat's host; the caller holds the fork gate. */
  const runHere = useCallback(
    async (
      agent: TuiAgent,
      target: ChatForkRunTarget,
      forkFrom: StructuredAgentSessionForkSource,
      retry?: () => void
    ): Promise<void> => {
      // The chat it was asked from may have left the screen while the sheet was up.
      const leftScreen = (): boolean => {
        const shown = latestController.current
        if (
          resolveMobileNativeChatSessionId(shown.selection.activeSessionTab) === forkFrom.sessionId
        ) {
          return false
        }
        shown.feedback.showToast(chatForkCopy.notOnScreen(), 4000)
        return true
      }
      if (leftScreen()) {
        return
      }
      const current = latestController.current
      busyRef.current = true
      // The sheet closes at once and the fork runs behind it; toasts say how it goes.
      const closed = new Promise<void>((resolve) => {
        sheetClosed.current = resolve
        setTimeout(resolve, SHEET_CLOSE_FALLBACK_MS)
      })
      close()
      current.feedback.showToast(chatForkCopy.forking(TUI_AGENT_DISPLAY_NAMES[agent]), 3000)
      // A new worktree asks its branch in an Alert, which iOS drops while the sheet's Modal closes.
      try {
        if (target.workspace.kind === 'new') {
          await closed
          if (leftScreen()) {
            return
          }
        }
        await runChatFork(
          {
            client: current.connection.client,
            hostId: current.route.hostId,
            worktreeId: current.route.worktreeId,
            agent,
            terminal: current.selection.activeSessionTab?.type === 'terminal',
            recap: chatForkRecapOf(current, agent)
          },
          {
            createFork,
            createWorktreeFork,
            acquireHost,
            // A fork that ends after you moved on stays in its workspace's list instead of taking you there.
            openSession: (hostId, worktreeId, name) => {
              const now = latestController.current
              if (
                mounted.current &&
                now.route.worktreeId === current.route.worktreeId &&
                now.selection.activeSessionTab?.id === current.selection.activeSessionTab?.id
              ) {
                openMobileSession({ hostId, worktreeId, name })
              }
            },
            onProgress: (step) => {
              if (step) {
                current.feedback.showToast(step, 3000)
              }
            },
            showToast: current.feedback.showToast
          },
          target,
          forkFrom,
          retry
        )
      } catch (error) {
        // runChatFork reports its own launch outcomes; a throw past it is a plain failure.
        const detail = error instanceof Error ? error.message.trim() : ''
        latestController.current.feedback.showToast(
          chatForkCopy.failed(TUI_AGENT_DISPLAY_NAMES[target.agent], detail),
          4000
        )
      } finally {
        busyRef.current = false
      }
    },
    [acquireHost, close, createFork, createWorktreeFork, latestController, openMobileSession]
  )
  const shellSheet = useChatForkShellHandoff({ fork, latestController, executionHost, runHere })
  const open = useCallback(
    (message: NativeChatMessage, preset: ChatForkPreset = null) => {
      if (busyRef.current) {
        return
      }
      // In the served page the app's own sheet lists every paired host; this one knows only its own.
      if (shellSheet) {
        shellSheet(message, preset)
        return
      }
      setRequest({ message, preset, visible: true })
    },
    [shellSheet]
  )
  const confirm = useCallback(
    (target: ChatForkRunTarget) => {
      const current = latestController.current
      const message = request?.message
      const agent = current.nativeChat.nativeChatController.nativeChatAgent
      if (!message || busyRef.current || !agent || !isTuiAgent(agent)) {
        return
      }
      // A relay exports the transcript, so it needs no local copy support.
      const kind = target.path === 'recap' ? 'recap' : target.path === 'relay' ? 'relay' : 'copy'
      const started = fork.forkWith(
        message,
        (_agent, forkFrom, retry) => runHere(agent, target, forkFrom, retry),
        kind
      )
      if (!started) {
        close()
        current.feedback.showToast(chatForkCopy.notNow(), 3000)
      }
    },
    [close, fork, latestController, request, runHere]
  )
  const read = request ? chatForkSheetSource(input.controller, fork, executionHost) : null
  // A served page without the app's sheet can't ask a new worktree's branch: its Alert is a no-op.
  const source = read && Platform.OS === 'web' ? { ...read, canNewWorktree: false } : read
  if (!request || !source) {
    return { open, sheet: null }
  }
  return {
    open,
    sheet: (
      <MobileChatForkSheet
        key={request.message.id}
        visible={request.visible}
        preset={request.preset}
        source={source}
        onConfirm={confirm}
        onClose={close}
        onAfterClose={() => {
          sheetClosed.current?.()
          sheetClosed.current = null
          setRequest((current) => (current?.visible ? current : null))
        }}
      />
    )
  }
}
