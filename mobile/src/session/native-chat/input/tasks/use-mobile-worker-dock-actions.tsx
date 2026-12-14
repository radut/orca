// The Workers sheet's owner actions, as the desktop dock has them: move a worker to another computer
// (orchestration.workerMove, the desktop's call and targets) and start a new worker as this chat, here
// or on a pod of a configured pool (orchestration.chatWorkerStart).
import { useCallback, useMemo, useState, type ReactNode } from 'react'
import * as z from 'zod'
import { ArrowRightLeft, Boxes, Monitor } from 'lucide-react-native'
import {
  readWorkerMoveTargets,
  readWorkerStartPools,
  type WorkerMoveTarget
} from '../../../../../../src/shared/orchestration/fleet-dashboard/worker-move-targets'
import type { WorkerDockEntry } from '../../../../../../src/shared/orchestration/dock/worker-dock'
import {
  formatOrcaSessionAddress,
  isOrcaSessionId
} from '../../../../../../src/shared/agent-session/identity/orca-session-address'
import {
  ActionSheetModal,
  type ActionSheetAction
} from '../../../../components/sheets/ActionSheetModal'
import { TextInputModal } from '../../../../components/sheets/TextInputModal'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import {
  bindDeferredRpcOperation,
  defineRpcOperation
} from '../../../../transport/rpc/rpc-operation'
import { rpcResultVariant } from '../../../../transport/rpc/rpc-operation-result-reader'
import type { RpcClient } from '../../../../transport/rpc/rpc-client-contract'

/** Who owns the sheet's workers: the chat, on the host the phone reads it from. */
export type MobileWorkerDockOwner = {
  client: RpcClient
  sessionId: string
  onToast?: (message: string) => void
}

const placesRead = bindDeferredRpcOperation(
  defineRpcOperation({
    name: 'orchestration.worker-dock-places',
    method: 'orchestration.workerMoveTargets',
    acceptance: 'object-result-or-null',
    barrier: 'after-caller-barrier',
    read: rpcResultVariant('worker-dock-places', z.object({}).passthrough())
  })
)

const workerMoveWrite = bindDeferredRpcOperation(
  defineRpcOperation({
    name: 'orchestration.worker-dock-move',
    method: 'orchestration.workerMove',
    acceptance: 'object-result-or-null',
    barrier: 'after-caller-barrier',
    read: rpcResultVariant('worker-dock-moved', z.object({}).passthrough())
  })
)

const chatWorkerStartWrite = bindDeferredRpcOperation(
  defineRpcOperation({
    name: 'orchestration.chat-worker-start',
    method: 'orchestration.chatWorkerStart',
    acceptance: 'object-result-or-null',
    barrier: 'after-caller-barrier',
    read: rpcResultVariant('chat-worker-started', z.object({}).passthrough())
  })
)

const READ_OPTIONS = { timeoutMs: 5_000, budgetSpansConnect: true }
// A move seals, copies and resumes a turn; a pool start may wait for its pod: minutes, not seconds.
const WRITE_OPTIONS = { timeoutMs: 600_000, failWhenDisconnected: true }

type Places = { targets: WorkerMoveTarget[]; pools: string[] }
type Picking = { kind: 'move'; row: WorkerDockEntry } | { kind: 'where'; spec: string }

export function useMobileWorkerDockActions(owner: MobileWorkerDockOwner | null | undefined): {
  /** Reads where workers can go; called as the sheet opens. Null places: the fleet is off. */
  refresh: () => void
  canMove: boolean
  move: (row: WorkerDockEntry) => void
  newWorker: (() => void) | null
  sheets: ReactNode
} {
  const t = useMobileTranslation()
  const client = owner?.client ?? null
  const party =
    owner && isOrcaSessionId(owner.sessionId) ? formatOrcaSessionAddress(owner.sessionId) : null
  const toast = owner?.onToast
  const [places, setPlaces] = useState<Places | null>(null)
  const [picking, setPicking] = useState<Picking | null>(null)
  const [asking, setAsking] = useState(false)
  const refresh = useCallback(() => {
    if (!client) {
      return
    }
    void placesRead
      .request(client, {}, READ_OPTIONS)
      .then((reply) => placesRead.interpret(reply))
      .then((answer) =>
        setPlaces(
          answer
            ? { targets: readWorkerMoveTargets(answer), pools: readWorkerStartPools(answer) }
            : null
        )
      )
      .catch(() => setPlaces(null))
  }, [client])
  const say = (message: string) => toast?.(message)
  const moveTo = async (row: WorkerDockEntry, to: WorkerMoveTarget): Promise<void> => {
    if (!client) {
      return
    }
    const name = to.name ?? t('components.native-chat.workerDock.moveHere', 'This computer')
    say(t('components.native-chat.workerDock.moveStarted', 'Moving to {{name}}…', { name }))
    const reply = await workerMoveWrite
      .request(client, { dispatch: row.dispatchId, to: to.id }, WRITE_OPTIONS)
      .catch((error: unknown) => ({ ok: false as const, error: { message: String(error) } }))
    if (!reply.ok) {
      say(
        `${t('components.native-chat.workerDock.moveFailed', "Couldn't move this worker")}: ${reply.error.message}`
      )
    }
  }
  const start = async (task: string, pool: string | null): Promise<void> => {
    if (!client || !party) {
      return
    }
    say(t('components.native-chat.workerDock.newWorkerStarting', 'Starting…'))
    const reply = await chatWorkerStartWrite
      .request(client, { chat: party, spec: task, ...(pool ? { pool } : {}) }, WRITE_OPTIONS)
      .catch((error: unknown) => ({ ok: false as const, error: { message: String(error) } }))
    if (!reply.ok) {
      say(reply.error.message)
    }
  }
  const pickActions = (): ActionSheetAction[] => {
    if (picking?.kind === 'move') {
      const row = picking.row
      return (places?.targets ?? [])
        .toSorted((a, b) => Number(a.worker === false) - Number(b.worker === false))
        .map((target) => ({
          id: target.id,
          label: target.name ?? t('components.native-chat.workerDock.moveHere', 'This computer'),
          icon: target.name ? ArrowRightLeft : Monitor,
          disabled: target.worker === false,
          ...(target.worker === false
            ? {
                hint: t(
                  'components.native-chat.workerDock.moveNotWorker',
                  'Not a worker: make it one in Fleet.'
                )
              }
            : {}),
          closeBeforePress: true,
          onPress: () => {
            setPicking(null)
            void moveTo(row, target)
          }
        }))
    }
    if (picking?.kind === 'where') {
      const task = picking.spec
      return [
        {
          id: 'here',
          label: t(
            'components.native-chat.workerDock.newWorkerHere',
            'New worker on this computer'
          ),
          icon: Monitor,
          closeBeforePress: true,
          onPress: () => {
            setPicking(null)
            void start(task, null)
          }
        },
        ...(places?.pools ?? []).map((pool) => ({
          id: `pool:${pool}`,
          label: t(
            'components.native-chat.workerDock.newWorkerInPool',
            'New worker in pool {{pool}}',
            {
              pool
            }
          ),
          icon: Boxes,
          closeBeforePress: true,
          onPress: () => {
            setPicking(null)
            void start(task, pool)
          }
        }))
      ]
    }
    return []
  }
  const sheets = (
    <>
      <ActionSheetModal
        visible={picking !== null}
        title={
          picking?.kind === 'move'
            ? t('components.native-chat.workerDock.moveName', 'Move {{name}} to another computer', {
                name: picking.row.title || picking.row.name
              })
            : t('components.native-chat.workerDock.newWorkerTitle', 'New worker')
        }
        actions={pickActions()}
        onClose={() => setPicking(null)}
      />
      <TextInputModal
        visible={asking}
        title={t('components.native-chat.workerDock.newWorkerTitle', 'New worker')}
        message={t(
          'components.native-chat.workerDock.newWorkerHint',
          'It starts as a worker of this chat and reports back here.'
        )}
        placeholder={t('components.native-chat.workerDock.newWorkerTask', 'What should it do?')}
        cancelLabel={t('components.native-chat.workerDock.newWorkerCancel', 'Cancel')}
        onCancel={() => setAsking(false)}
        onSubmit={(value) => {
          const task = value.trim()
          setAsking(false)
          if (!task) {
            return
          }
          // With a pool to choose, ask where; else it starts here.
          if (places && places.pools.length > 0) {
            setPicking({ kind: 'where', spec: task })
          } else {
            void start(task, null)
          }
        }}
      />
    </>
  )
  return {
    refresh,
    canMove: Boolean(places && places.targets.length > 0),
    move: (row) => setPicking({ kind: 'move', row }),
    newWorker: client && party ? () => setAsking(true) : null,
    sheets
  }
}

/** The dock's owner for a chat's worker actions: its host connection and session, once there is one. */
export function useMobileWorkerDockOwner(
  source: { client: RpcClient; sessionId: string } | null,
  onToast?: (message: string) => void
): MobileWorkerDockOwner | null {
  return useMemo(
    () => (source ? { client: source.client, sessionId: source.sessionId, onToast } : null),
    [source, onToast]
  )
}
