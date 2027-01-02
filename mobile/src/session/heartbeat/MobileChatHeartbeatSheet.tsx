import { useEffect, useRef, useState } from 'react'
import { BottomDrawer } from '../../components/bottom-drawer/BottomDrawer'
import { TextField } from '../../components/composer-input/TextField'
import { groupFieldStylesSheet } from '../../components/composer-input/composer-input-styles'
import { ListRow } from '../../components/list/ListRow'
import { SheetHeader } from '../../components/nav-bar/SheetHeader'
import { SettingsNote, SettingsSection } from '../../settings/settings-screen-frame'
import { useThemedStyles } from '../../theme/themed-styles'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import {
  CHAT_HEARTBEAT_DEFAULT_EVERY_MS,
  CHAT_HEARTBEAT_DEFAULT_MESSAGE,
  CHAT_HEARTBEAT_MAX_BEATS,
  formatChatHeartbeatInterval,
  parseChatHeartbeatInterval,
  type ChatHeartbeat,
  type ChatHeartbeatList,
  type ChatHeartbeatSetInput
} from '../../../../src/shared/native-chat/chat-heartbeat/chat-heartbeat-contract'
import { errorMessage } from '../../../../src/shared/errors/error-message'

/** A chat by its session ID, or a terminal by its handle: the host names the agent in it. */
export type MobileChatHeartbeatTarget = { chat: string; title: string }

async function call<T>(client: RpcClient, method: string, params: unknown): Promise<T> {
  const response = await client.sendRequest(method, params)
  if (!response.ok) {
    throw new Error(response.error.message)
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: chatHeartbeat methods answer with these shapes.
  return response.result as T
}

/** The phone's Heartbeat…: interval, message and cap for nudging an idle chat, as on desktop. */
export function MobileChatHeartbeatSheet({
  client,
  target,
  onClose
}: {
  client: RpcClient | null
  target: MobileChatHeartbeatTarget | null
  onClose: () => void
}) {
  return (
    <BottomDrawer visible={target !== null} onClose={onClose}>
      {target && client ? (
        <HeartbeatForm key={target.chat} client={client} target={target} onClose={onClose} />
      ) : null}
    </BottomDrawer>
  )
}

function HeartbeatForm({
  client,
  target,
  onClose
}: {
  client: RpcClient
  target: MobileChatHeartbeatTarget
  onClose: () => void
}) {
  const t = useMobileTranslation()
  const fieldStyles = useThemedStyles(groupFieldStylesSheet)
  const [current, setCurrent] = useState<ChatHeartbeat | null>(null)
  const [every, setEvery] = useState(formatChatHeartbeatInterval(CHAT_HEARTBEAT_DEFAULT_EVERY_MS))
  const [message, setMessage] = useState(CHAT_HEARTBEAT_DEFAULT_MESSAGE)
  const [max, setMax] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const edited = useRef(false)

  useEffect(() => {
    let live = true
    void call<ChatHeartbeatList>(client, 'chatHeartbeat.list', { chat: target.chat })
      .then(({ heartbeats }) => {
        const found = heartbeats[0]
        if (!live || !found) {
          return
        }
        setCurrent(found)
        // Never replace what the person already typed.
        if (edited.current) {
          return
        }
        setEvery(formatChatHeartbeatInterval(found.everyMs))
        setMessage(found.message)
        setMax(found.maxBeats === null ? '' : String(found.maxBeats))
      })
      .catch(() => {
        // An older host has no heartbeats; Start says why if it can't take one.
      })
    return () => {
      live = false
    }
  }, [client, target.chat])

  const everyMs = parseChatHeartbeatInterval(every)
  const maxBeats = max.trim() === '' ? null : Number(max)
  const maxValid =
    maxBeats === null ||
    (Number.isInteger(maxBeats) && maxBeats >= 1 && maxBeats <= CHAT_HEARTBEAT_MAX_BEATS)
  const filled = everyMs !== null && message.trim() !== '' && maxValid

  const run = (input: ChatHeartbeatSetInput): void => {
    setBusy(true)
    setError(null)
    call(client, 'chatHeartbeat.set', input)
      .then(onClose)
      .catch((failure: unknown) => {
        setBusy(false)
        setError(errorMessage(failure))
      })
  }

  return (
    <>
      <SheetHeader
        title={t('session.heartbeat.title', 'Heartbeat')}
        subtitle={target.title}
        leading={{ label: t('common.cancel', 'Cancel'), onPress: onClose }}
        trailing={{
          label: current ? t('common.save', 'Save') : t('session.heartbeat.start', 'Start'),
          disabled: !filled,
          busy,
          onPress: () =>
            filled &&
            run({ chat: target.chat, everyMs: everyMs!, message: message.trim(), maxBeats })
        }}
      />
      <TextField
        value={every}
        onChangeText={(value) => {
          edited.current = true
          setEvery(value)
        }}
        placeholder={t('session.heartbeat.every', 'Every (idle), e.g. 10m')}
        accessibilityLabel={t('session.heartbeat.everyLabel', 'Every (idle)')}
        autoCapitalize="none"
        autoCorrect={false}
        style={fieldStyles.underHeader}
      />
      <TextField
        value={message}
        onChangeText={(value) => {
          edited.current = true
          setMessage(value)
        }}
        placeholder={t('session.heartbeat.message', 'Message')}
        accessibilityLabel={t('session.heartbeat.message', 'Message')}
        multiline
        style={fieldStyles.underHeader}
      />
      <TextField
        value={max}
        onChangeText={(value) => {
          edited.current = true
          setMax(value)
        }}
        placeholder={t('session.heartbeat.max', 'Max beats (blank for no limit)')}
        accessibilityLabel={t('session.heartbeat.maxLabel', 'Max beats')}
        keyboardType="number-pad"
        style={fieldStyles.underHeader}
      />
      {error ? (
        <SettingsNote error>{error}</SettingsNote>
      ) : (
        <SettingsNote>
          {current
            ? t(
                'session.heartbeat.sent',
                '{{count}} sent so far. A running turn, an open question or someone typing skips a beat.',
                { count: current.beats }
              )
            : t(
                'session.heartbeat.hint',
                'Each time the agent sits idle this long, Orca sends the message. A running turn, an open question or someone typing skips a beat.'
              )}
        </SettingsNote>
      )}
      {current ? (
        <SettingsSection>
          <ListRow
            title={t('session.heartbeat.stop', 'Stop heartbeat')}
            destructive
            disabled={busy}
            onPress={() => run({ chat: target.chat, off: true })}
          />
        </SettingsSection>
      ) : null}
    </>
  )
}
