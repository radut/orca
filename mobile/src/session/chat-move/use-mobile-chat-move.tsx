import { useEffect, useState, type ReactNode } from 'react'
import * as z from 'zod'
import { ArrowRightLeft } from 'lucide-react-native'
import { ActionSheetModal, type ActionSheetAction } from '../../components/sheets/ActionSheetModal'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { bindDeferredRpcOperation, defineRpcOperation } from '../../transport/rpc/rpc-operation'
import { rpcResultVariant } from '../../transport/rpc/rpc-operation-result-reader'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import type { MobileSessionTab } from '../tabs/mobile-session-tabs'

type MoveTarget = { id: string; name: string | null }

const moveTargetsRead = bindDeferredRpcOperation(
  defineRpcOperation({
    name: 'orchestration.chat-move-targets',
    method: 'orchestration.workerMoveTargets',
    acceptance: 'object-result-or-null',
    barrier: 'after-caller-barrier',
    read: rpcResultVariant(
      'move-targets',
      z.object({ targets: z.array(z.object({ id: z.string(), name: z.string().nullable() })) })
    )
  })
)

const chatMoveWrite = bindDeferredRpcOperation(
  defineRpcOperation({
    name: 'orchestration.chat-move',
    method: 'orchestration.chatMove',
    acceptance: 'object-result-or-null',
    barrier: 'after-caller-barrier',
    read: rpcResultVariant('chat-moved', z.object({ moved: z.literal(true) }).passthrough())
  })
)

/** This host's own entry: the chat already runs here. */
const HERE = 'here'
const READ_OPTIONS = { timeoutMs: 5_000, budgetSpansConnect: true }
// A move packs, copies and rebuilds a worktree: minutes, not seconds.
const MOVE_OPTIONS = { timeoutMs: 600_000, failWhenDisconnected: true }

/**
 * "Move to host…" for a chat tab: the phone's host seals the chat, rebuilds its worktree on the
 * chosen paired server and resumes the conversation there. Only where the host's worker fleet is
 * on: its target list answers nothing otherwise, and the row stays out.
 */
export function useMobileChatMove(args: {
  client: RpcClient | null
  tab: MobileSessionTab | null
  showToast: (message: string) => void
}): { actions: ActionSheetAction[]; sheet: ReactNode } {
  const t = useMobileTranslation()
  const { client, tab, showToast } = args
  const sessionId = tab?.type === 'agent-session' ? tab.sessionId : null
  const [targets, setTargets] = useState<MoveTarget[] | null>(null)
  const [picking, setPicking] = useState<string | null>(null)
  useEffect(() => {
    setTargets(null)
    if (!client || !sessionId) {
      return
    }
    let cancelled = false
    void moveTargetsRead
      .request(client, {}, READ_OPTIONS)
      .then((reply) => moveTargetsRead.interpret(reply))
      .then((answer) => {
        if (!cancelled && answer) {
          setTargets(answer.targets.filter((target) => target.id !== HERE))
        }
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [client, sessionId])
  const move = async (to: MoveTarget, chat: string): Promise<void> => {
    if (!client) {
      return
    }
    const name = to.name ?? to.id
    showToast(t('session.chatMove.moving', 'Moving the chat to {{name}}…', { name }))
    try {
      const reply = await chatMoveWrite.request(
        client,
        { source: { kind: 'chat', sessionId: chat }, to: to.id },
        MOVE_OPTIONS
      )
      showToast(
        reply.ok
          ? t('session.chatMove.moved', 'Chat moved to {{name}}', { name })
          : t('session.chatMove.failed', 'The chat was not moved: {{reason}}', {
              reason: reply.error.message
            })
      )
    } catch (error) {
      showToast(
        t('session.chatMove.failed', 'The chat was not moved: {{reason}}', {
          reason: error instanceof Error ? error.message : String(error)
        })
      )
    }
  }
  const actions: ActionSheetAction[] =
    sessionId && targets && targets.length > 0
      ? [
          {
            id: 'moveToHost',
            label: t('session.chatMove.moveToHost', 'Move to host…'),
            icon: ArrowRightLeft,
            closeBeforePress: true,
            onPress: () => setPicking(sessionId)
          }
        ]
      : []
  const sheet = (
    <ActionSheetModal
      visible={picking !== null}
      title={t('session.chatMove.pickHost', 'Move this chat to')}
      actions={(targets ?? []).map((target) => ({
        id: target.id,
        label: target.name ?? target.id,
        closeBeforePress: true,
        onPress: () => {
          const chat = picking
          setPicking(null)
          if (chat) {
            void move(target, chat)
          }
        }
      }))}
      onClose={() => setPicking(null)}
    />
  )
  return { actions, sheet }
}
