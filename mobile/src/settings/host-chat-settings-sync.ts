import { useEffect, useRef, useState } from 'react'
import type { RpcClient } from '../transport/rpc/rpc-client-contract'
import { isMethodNotFoundRefusal } from '../transport/rpc/rpc-acceptance-policies'
import { subscribeSharedClientEvents } from '../transport/connection/shared-client-events'
import {
  isHostChatSettingKey,
  type HostChatSettingKey,
  type HostChatSettings
} from './host-chat-settings-model'
import { hostChatSettingsRead, hostChatSettingWrite } from './host-chat-settings-operations'
import { createAnswerOrder } from './host-chat-answer-order'
import { deletionKeys, isCleanupOptOut, replyKeeps } from './host-workspace-settings-sections'

/** `launchUnconfirmed`: an agent launch save's reply was lost and its editor reloads. */
export type HostChatWriteNotice = 'failed' | 'unconfirmed' | 'unreadable' | 'launchUnconfirmed'

/**
 * The computer's settings as the screen shows them, with one queue of writes. `onInvalidate` hears
 * a disconnect or transport migration, after which open pickers must close.
 */
export function useHostChatSettingsSync({
  client,
  queueUnverified,
  onInvalidate
}: {
  client: RpcClient | null
  queueUnverified: boolean
  onInvalidate: () => void
}) {
  // Bound to the client that read it, so a replacement client's failed first read can't leave it editable.
  const [shown, setShown] = useState<{ client: RpcClient; settings: HostChatSettings } | null>(null)
  const settings = shown && shown.client === client ? shown.settings : null
  const [readAttempt, setReadAttempt] = useState(0)
  const [readFailed, setReadFailed] = useState(false)
  const [writeNotice, setWriteNotice] = useState<HostChatWriteNotice | null>(null)
  const [pendingWrites, setPendingWrites] = useState(0)
  // A lost write reply left a guess on screen that no read of this computer has replaced yet.
  const [unverified, setUnverified] = useState(false)
  // Kept apart from writeNotice so a later queue write can't hide this lock's Retry.
  const [recoveryFailed, setRecoveryFailed] = useState(false)
  const writeQueue = useRef<Promise<void>>(Promise.resolve())
  const [answers] = useState(createAnswerOrder)
  // Writes snapshot this, not render state, so a queued write sees the settled result of the one before.
  const settingsRef = useRef<HostChatSettings | null>(null)
  const settingsOwner = useRef<RpcClient | null>(null)
  // Bumped on disconnect: a reconnect may hand back the same client, which must read again first.
  const acquisition = useRef(0)
  const invalidate = useRef(onInvalidate)
  invalidate.current = onInvalidate
  const showSettings = (owner: RpcClient, next: HostChatSettings, epoch: number) => {
    if (epoch === acquisition.current) {
      settingsRef.current = next
      settingsOwner.current = owner
      setShown({ client: owner, settings: next })
    }
  }
  const reread = () => setReadAttempt((attempt) => attempt + 1)

  useEffect(() => {
    if (!client) {
      acquisition.current += 1
      settingsRef.current = null
      settingsOwner.current = null
      setShown(null)
      invalidate.current()
      return
    }
    let cancelled = false
    const epoch = acquisition.current
    const read = answers.beginRead()
    const generation = client.getGeneration?.()
    setReadFailed(false)
    void hostChatSettingsRead
      .request(client)
      .catch(() => null)
      .then((reply) => {
        if (cancelled) {
          return
        }
        // A snapshot from before a transport migration may be stale, so read again.
        if (reply !== null && client.getGeneration?.() !== generation) {
          reread()
          return
        }
        // A newer answer already showed; one from an earlier acquisition showed nothing, so read again.
        if (!read.current()) {
          if (settingsOwner.current !== client) {
            reread()
          }
          return
        }
        const verdict = reply === null ? null : hostChatSettingsRead.interpret(reply)
        // A refused reread reports nothing current: keep what's shown, its lock and Retry.
        // Only a computer without settings.get is too old; any other refusal can be retried.
        if (
          !verdict?.accepted &&
          (reply === null || settingsOwner.current === client || !isMethodNotFoundRefusal(reply))
        ) {
          setReadFailed(true)
          return
        }
        read.land()
        showSettings(client, verdict?.accepted ? (verdict.value ?? {}) : {}, epoch)
        setUnverified(false)
        setRecoveryFailed(false)
      })
    return () => {
      cancelled = true
    }
  }, [client, readAttempt])

  useEffect(() => {
    if (!client) {
      return
    }
    // A transport migration with nothing in flight leaves the shown snapshot unverified: lock and reread.
    const generation = client.getGeneration?.()
    return client.onStateChange((state) => {
      if (state === 'connected' && client.getGeneration?.() !== generation) {
        setUnverified(true)
        invalidate.current()
        reread()
      }
    })
  }, [client, readAttempt])

  useEffect(() => {
    if (!client) {
      return
    }
    // The computer enforces its own value, so a desktop edit must reach these rows too. A fresh
    // ready may follow changes this stream missed.
    return subscribeSharedClientEvents(client, (event) => {
      if (
        (event.type === 'settingsChanged' && event.keys.some(isHostChatSettingKey)) ||
        (event.type === 'ready' && !('joined' in event))
      ) {
        reread()
      }
    })
  }, [client])

  // One change at a time, so a rollback snapshot never holds another pending change. Each run gets
  // the acquisition it started in, as its outcome is stale once a reconnect has started over.
  function mutate(run: (epoch: number) => Promise<void>): Promise<void> {
    setPendingWrites((count) => count + 1)
    setWriteNotice(null)
    writeQueue.current = writeQueue.current
      .then(() => run(acquisition.current))
      .catch(() => {})
      .finally(() => setPendingWrites((count) => count - 1))
    return writeQueue.current
  }
  const saving = pendingWrites > 0

  useEffect(() => {
    // Once both values are reread, only the unconfirmed write is still worth flagging.
    if (!unverified && !queueUnverified) {
      setWriteNotice((notice) => (notice === 'unreadable' ? 'unconfirmed' : notice))
    }
  }, [unverified, queueUnverified])

  // An empty change names no value: the host only finishes saving its current cleanup choice.
  function write(change: Partial<HostChatSettings> = {}): Promise<void> {
    if (!client || !settings) {
      return Promise.resolve()
    }
    const keys = Object.keys(change).filter(
      (key): key is HostChatSettingKey => isHostChatSettingKey(key) && change[key] !== undefined
    )
    const optOut = keys.some((key) => isCleanupOptOut(key, change[key]))
    return mutate(async (epoch) => {
      const previous = settingsRef.current
      if (!previous) {
        return
      }
      const guess = { ...previous, ...change }
      // Cleanup choices still unsaved must hold too, or an unrelated reply would flip them back unnoticed.
      const chosen = [...keys, ...(previous.historyCleanupUnsaved ? deletionKeys(previous) : [])]
      answers.landNow()
      showSettings(client, guess, epoch)
      const writeGeneration = client.getGeneration?.()
      try {
        const reply = await hostChatSettingWrite.request(client, change)
        const verdict = hostChatSettingWrite.interpret(reply)
        if (!verdict.accepted || !verdict.value) {
          throw new Error('refused')
        }
        // A reply from before a transport migration is saved but may be stale: reread below.
        if (client.getGeneration?.() === writeGeneration) {
          answers.landNow()
          showSettings(client, verdict.value, epoch)
          // The reply is current, so a failed reread no longer applies; another editor may have replaced the pick.
          if (epoch === acquisition.current) {
            setReadFailed(false)
            const kept = verdict.value
            const keepsAll = chosen.every((name) => replyKeeps(kept, name, guess[name]))
            setWriteNotice((notice) => (keepsAll ? notice : 'unconfirmed'))
          }
          return
        }
      } catch {
        // A lost reply, or an error the host sent after applying it: reread below.
      }
      // A reconnect since started over: this write's outcome belongs to the old connection.
      if (epoch !== acquisition.current) {
        return
      }
      if (optOut && settingsRef.current) {
        // Kept until the host's own snapshot replaces it, in case the reread fails too.
        showSettings(client, { ...settingsRef.current, historyCleanupUnsaved: true }, epoch)
      }
      // The host may have saved it: keep the lock until it reports what it kept.
      setUnverified(true)
      const rereadGeneration = client.getGeneration?.()
      const rereadRank = answers.beginRead()
      const answer = await hostChatSettingsRead.request(client).then(
        (reply) => hostChatSettingsRead.interpret(reply),
        () => null
      )
      if (epoch !== acquisition.current) {
        return
      }
      // A newer read already replaced the guess, its lock and the settings this would show.
      if (!rereadRank.current()) {
        setWriteNotice('unconfirmed')
        return
      }
      // A refused or pre-migration reread reports nothing current, so the guess and its lock stay.
      const current = answer?.accepted && client.getGeneration?.() === rereadGeneration
      if (current) {
        rereadRank.land()
        showSettings(client, answer.value ?? {}, epoch)
        setUnverified(false)
      } else if (client.getGeneration?.() !== rereadGeneration) {
        reread()
      }
      setRecoveryFailed(!current)
      setWriteNotice(current ? 'unconfirmed' : 'unreadable')
    })
  }

  return {
    settings,
    readFailed,
    writeNotice,
    setWriteNotice,
    saving,
    unverified,
    recoveryFailed,
    // A guess left on screen locks its own controls until the computer reports that value again.
    locked: saving || unverified,
    isCurrent: (epoch: number) => epoch === acquisition.current,
    reread,
    mutate,
    write
  }
}
