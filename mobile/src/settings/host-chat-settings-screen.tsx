import { useEffect, useMemo, useState } from 'react'
import { BottomDrawerModalHost } from '../components/bottom-drawer/bottom-drawer-modal-host'
import { ListRow } from '../components/list/ListGroup'
import { MobileSwitch } from '../components/controls/MobileSwitch'
import { PickerModal } from '../components/sheets/PickerModal'
import { loadHosts, peekHosts } from '../host-catalog/host-store'
import type { HostProfile } from '../host-catalog/host-profile'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import type { RpcClient } from '../transport/rpc/rpc-client-contract'
import { useHostStatusGates } from '../transport/connection/host-status-gates'
import { useFocusedSettingsHostClients } from './settings-host-client-connections'
import { SettingsEmptyRow, SettingsScreen, SettingsSection } from './settings-screen-frame'
import {
  HOST_CHAT_AUTOMATION_KEYS,
  HOST_CHAT_SWITCH_KEYS,
  type HostChatAutomationKey,
  type HostChatSettingKey,
  type HostChatSettings
} from './host-chat-settings-model'
import { useHostChatQueueFollowUps } from './host-chat-queue-follow-ups'
import { useHostChatSettingsSync } from './host-chat-settings-sync'
import { idleStopLabel, idleStopOptions, switchCopy } from './host-chat-settings-copy'
import { HostChatRereadRow, HostChatWriteNote } from './host-chat-settings-notices'
import { useHostWorkspaceSettingsSections } from './host-workspace-settings-sections'
import { useHostAgentBehaviorEditor } from './host-agent-behavior-editor'
import { useHostAgentLaunchEditor } from './host-agent-launch-editor'
import { hostChatPreferenceGroups } from './host-chat-preference-groups'
import { useHostSettingSections } from './host-setting-rows'
import {
  automationRowCopy,
  runSessionCloseLabel,
  runSessionCloseOptions
} from './host-chat-automation-rows'

/** Chat settings a computer keeps for its own chats; each row shows only when that computer accepts it. */
export default function HostChatSettingsScreen({
  hostId,
  onBack
}: {
  hostId: string
  onBack: () => void
}) {
  const t = useMobileTranslation()
  const [host, setHost] = useState<HostProfile | undefined>(() =>
    peekHosts()?.find((candidate) => candidate.id === hostId)
  )
  useEffect(() => {
    void loadHosts()
      .then((hosts) => setHost(hosts.find((candidate) => candidate.id === hostId)))
      // The title falls back to "this computer"; the settings don't depend on the name.
      .catch(() => {})
  }, [hostId])
  const hostIds = useMemo(() => [hostId], [hostId])
  const { clients } = useFocusedSettingsHostClients(hostIds)
  const entry = clients.find((candidate) => candidate.hostId === hostId)
  const client: RpcClient | null = entry?.state === 'connected' ? entry.client : null
  // This computer answers the write, so its own capabilities decide whether it accepts the value.
  const { hostCapabilities } = useHostStatusGates({
    hostId,
    client,
    connState: entry?.state ?? 'disconnected'
  })
  const queueFollowUps = useHostChatQueueFollowUps(client, hostCapabilities)

  const [idlePickerOpen, setIdlePickerOpen] = useState(false)
  const [automationPicker, setAutomationPicker] = useState<HostChatAutomationKey | null>(null)
  const sync = useHostChatSettingsSync({
    client,
    queueUnverified: queueFollowUps.unverified,
    onInvalidate: () => {
      setIdlePickerOpen(false)
      setAutomationPicker(null)
    }
  })
  const { settings, readFailed, writeNotice, saving, locked, write } = sync
  const queueLocked = saving || queueFollowUps.unverified || queueFollowUps.writing
  const writeKey = <K extends HostChatSettingKey>(key: K, value: HostChatSettings[K]) =>
    write({ [key]: value })
  // The host reports a cleanup change it hasn't saved, whichever way the switches point.
  const cleanupRetry = settings?.historyCleanupUnsaved === true

  const hostName = host?.name ?? t('settings.hostChatSettings.thisComputer', 'this computer')
  const behavior = useHostAgentBehaviorEditor({
    settings,
    write: writeKey,
    saving: locked,
    hostName
  })
  const launch = useHostAgentLaunchEditor({
    client,
    hostCapabilities,
    hostName: host?.name,
    enqueue: (run) => sync.mutate(run),
    onFailed: () => sync.setWriteNotice('failed'),
    onUnconfirmed: () => sync.setWriteNotice('launchUnconfirmed')
  })
  const workspace = useHostWorkspaceSettingsSections({
    settings,
    write: (change) => void write(change),
    connected: client !== null,
    saving: locked,
    hostName: host?.name,
    t
  })
  const preferences = useHostSettingSections({
    groups: hostChatPreferenceGroups({
      settings,
      write: (key, value) => void writeKey(key, value),
      t
    }),
    hostName: host?.name
  })
  const title = t('settings.hostChatSettings.title', 'Settings on {{name}}', { name: hostName })
  const idleStop = settings?.nativeChatIdleStopMinutes
  const switches = HOST_CHAT_SWITCH_KEYS.filter((key) => settings?.[key] !== undefined)
  const automationKeys = HOST_CHAT_AUTOMATION_KEYS.filter((key) => settings?.[key] !== undefined)
  const pickedAutomation = automationPicker === null ? undefined : settings?.[automationPicker]
  const empty =
    settings !== null &&
    switches.length === 0 &&
    idleStop === undefined &&
    queueFollowUps.value === null &&
    !workspace.hasRows &&
    !preferences.hasRows &&
    !behavior.shown &&
    launch.loaded &&
    !launch.available &&
    automationKeys.length === 0
  const queueTitle = t(
    'settings.hostChatSettings.queueFollowUpsDesktopTitle',
    'Queue follow-ups on its desktop'
  )
  // Its own live report and capability gate it, so it shows even while the other settings load.
  const queueSection = (first: boolean) =>
    queueFollowUps.value === null ? null : (
      <SettingsSection
        first={first}
        footer={t(
          'settings.hostChatSettings.queueFollowUpsDesktopFooter',
          'Changes only Orca on this computer: there, messages sent while the agent works wait as cards until the turn ends. This phone uses its own Queue follow-ups switch in Chat settings.'
        )}
      >
        <ListRow
          title={queueTitle}
          accessory={
            <MobileSwitch
              accessibilityLabel={queueTitle}
              value={queueFollowUps.value}
              disabled={queueLocked}
              onValueChange={(next) =>
                void sync.mutate(async (epoch) => {
                  const outcome = await queueFollowUps.write(next)
                  // The lock and Retry live on the shared preference; the notice belongs to this acquisition.
                  if (sync.isCurrent(epoch) && outcome !== 'saved') {
                    sync.setWriteNotice(outcome)
                  }
                })
              }
              testID="host-chat-nativeChatQueueFollowUps"
            />
          }
        />
      </SettingsSection>
    )
  // A guess left by a write whose reply and reread were lost: Retry reads it again.
  const queueReread = queueFollowUps.unverified && !queueFollowUps.writing
  const rereadRow = (settingsReread: boolean) =>
    !saving && (settingsReread || queueReread) ? (
      <HostChatRereadRow
        t={t}
        onPress={() => {
          if (settingsReread) {
            sync.reread()
          }
          if (queueReread) {
            queueFollowUps.recheck()
          }
        }}
      />
    ) : null
  const unverified = sync.unverified || queueFollowUps.unverified
  // A lost launch save is told once its reload settles, as the rows then show what the host kept.
  const launchNotice = writeNotice === 'launchUnconfirmed' ? launch.reload : null
  const notice = (
    <HostChatWriteNote
      t={t}
      kind={
        writeNotice === 'failed'
          ? 'failed'
          : launchNotice === 'pending'
            ? null
            : writeNotice !== null || cleanupRetry || (unverified && !saving)
              ? 'unconfirmed'
              : null
      }
      stale={readFailed || writeNotice === 'unreadable' || unverified || launchNotice === 'stale'}
    />
  )

  return (
    <SettingsScreen
      title={title}
      onBack={onBack}
      overlays={
        <BottomDrawerModalHost>
          {launch.overlays}
          {behavior.overlays}
          {workspace.overlays}
          {preferences.overlays}
          <PickerModal<string>
            visible={idlePickerOpen && !locked && client !== null && idleStop !== undefined}
            title={t('settings.hostChatSettings.idleStopTitle', 'Stop idle agents after')}
            subtitle={host?.name}
            options={idleStopOptions(idleStop, t)}
            selected={idleStop === undefined ? '' : String(idleStop)}
            onSelect={(value) => {
              if (!locked) {
                void write({ nativeChatIdleStopMinutes: Number(value) })
              }
            }}
            onClose={() => setIdlePickerOpen(false)}
          />
          <PickerModal<string>
            visible={automationPicker !== null && !locked && pickedAutomation !== undefined}
            title={automationPicker ? automationRowCopy(automationPicker, t).title : ''}
            subtitle={host?.name}
            options={runSessionCloseOptions(pickedAutomation, t)}
            selected={pickedAutomation === undefined ? '' : String(pickedAutomation)}
            onSelect={(value) => {
              if (automationPicker && !locked) {
                void writeKey(automationPicker, Number(value))
              }
            }}
            onClose={() => setAutomationPicker(null)}
          />
        </BottomDrawerModalHost>
      }
    >
      {client && settings === null ? (
        <>
          <SettingsSection first>
            <SettingsEmptyRow>
              {readFailed
                ? t(
                    'settings.hostChatSettings.loadFailed',
                    'Couldn’t load this computer’s settings.'
                  )
                : t('settings.hostChatSettings.loading', 'Loading…')}
            </SettingsEmptyRow>
            {readFailed ? (
              <ListRow
                title={t('common.retry', 'Retry')}
                accent
                onPress={sync.reread}
                testID="host-chat-settings-retry"
              />
            ) : null}
          </SettingsSection>
          {queueSection(false)}
          {notice}
          {rereadRow(false)}
        </>
      ) : !client || settings === null ? (
        <SettingsSection first>
          <SettingsEmptyRow>
            {t(
              'settings.hostChatSettings.offline',
              'Connect to this computer to change its settings.'
            )}
          </SettingsEmptyRow>
        </SettingsSection>
      ) : empty ? (
        <SettingsSection first>
          <SettingsEmptyRow>
            {t(
              'settings.hostChatSettings.unsupported',
              'Update Orca on this computer to change its settings here.'
            )}
          </SettingsEmptyRow>
        </SettingsSection>
      ) : (
        <>
          {switches.map((key, index) => {
            const copy = switchCopy(key, t)
            return (
              <SettingsSection key={key} first={index === 0} footer={copy.footer}>
                <ListRow
                  title={copy.title}
                  accessory={
                    <MobileSwitch
                      accessibilityLabel={copy.title}
                      value={settings[key] === true}
                      disabled={locked}
                      onValueChange={(next) => void writeKey(key, next)}
                      testID={`host-chat-${key}`}
                    />
                  }
                />
              </SettingsSection>
            )
          })}
          {queueSection(switches.length === 0)}
          {idleStop !== undefined ? (
            <SettingsSection
              first={switches.length === 0 && queueFollowUps.value === null}
              footer={t(
                'settings.hostChatSettings.idleStopFooter',
                'Ends a chat’s agent after it sits idle this long, to free memory. The chat stays; your next message starts the agent again.'
              )}
            >
              <ListRow
                title={t('settings.hostChatSettings.idleStopTitle', 'Stop idle agents after')}
                value={idleStopLabel(idleStop, t)}
                picker
                disabled={locked}
                onPress={() => setIdlePickerOpen(true)}
                testID="host-chat-idle-stop"
              />
            </SettingsSection>
          ) : null}
          {automationKeys.length > 0 ? (
            <SettingsSection
              first={
                switches.length === 0 && queueFollowUps.value === null && idleStop === undefined
              }
              title={t('settings.hostChatSettings.automationsTitle', 'Automations')}
              footer={t(
                'settings.hostChatSettings.automationsFooter',
                'When a finished run’s terminal or chat closes, unless the automation sets its own times. Unless the automation keeps it, each new run also closes the previous run’s terminal or chat first, so a time longer than the gap between runs has no effect there. Run history keeps the output.'
              )}
            >
              {automationKeys.map((key) => {
                const copy = automationRowCopy(key, t)
                const minutes = settings[key]
                return (
                  <ListRow
                    key={key}
                    title={copy.title}
                    subtitle={copy.subtitle}
                    value={minutes === undefined ? undefined : runSessionCloseLabel(minutes, t)}
                    picker
                    disabled={locked}
                    onPress={() => setAutomationPicker(key)}
                    testID={`host-chat-${key}`}
                  />
                )
              })}
            </SettingsSection>
          ) : null}
          {launch.sections}
          {behavior.sections}
          {preferences.sections}
          {workspace.sections}
          {notice}
          {cleanupRetry ? (
            <SettingsSection>
              <ListRow
                title={t('common.retry', 'Retry')}
                accent
                disabled={saving}
                onPress={() => void write()}
                testID="host-chat-settings-write-retry"
              />
            </SettingsSection>
          ) : null}
          {rereadRow(sync.unverified && (readFailed || sync.recoveryFailed))}
        </>
      )}
    </SettingsScreen>
  )
}
