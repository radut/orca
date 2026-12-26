import { useId } from 'react'
import { X } from 'lucide-react'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import { NATIVE_CHAT_AGENTS } from '../../../../../shared/agent-launch/permissions/agent-chat-permission-support'
import { isTuiAgent } from '../../../../../shared/agent-launch/catalog/tui-agent-config'
import { tuiAgentDisplayName } from '../../../../../shared/agent-launch/catalog/tui-agent-display-names'
import { useTranslate } from '@/i18n/use-translate'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import { Button } from '../../ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { SettingsRow } from '../form-controls/SettingsFormControls'
import type { SettingsHostScope } from '../../../runtime/hosts/selection/settings-host-scope'
import {
  getHostSettingUnsupportedNote,
  getHostSettingUpdateFailedMessage,
  useHostSetting,
  useSettingsHostLabel
} from '../host-scope/use-host-setting'

const agentName = (agent: string): string => tuiAgentDisplayName(agent) ?? agent

/** The host running a chat hands it off, so the list reads and writes the host picked in Settings. */
export function NativeChatUsageLimitHandOffSetting({
  settings,
  updateSettings,
  hostScope,
  title,
  description
}: {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void
  hostScope: SettingsHostScope
  title: string
  description: string
}): React.JSX.Element {
  const t = useTranslate()
  const labelId = useId()
  const hostLabel = useSettingsHostLabel(hostScope.target)
  const { setting, update } = useHostSetting({
    owner: hostScope.target,
    settingKey: 'nativeChatUsageLimitHandOffAgents',
    localSettings: settings,
    updateLocalSettings: updateSettings,
    updateFailedMessage: getHostSettingUpdateFailedMessage(hostLabel, t)
  })
  const ready = setting.state === 'ready' && hostScope.available
  const order = setting.state === 'ready' ? setting.value : []
  const remaining = NATIVE_CHAT_AGENTS.filter((agent) => !order.includes(agent))
  return (
    <div className="space-y-2 pb-3">
      <SettingsRow
        className="pb-0"
        label={title}
        description={
          setting.state === 'unsupported'
            ? getHostSettingUnsupportedNote(hostLabel, t)
            : description
        }
        labelId={labelId}
        control={
          <Select
            // Always empty: picking an agent adds it to the end of the list.
            value=""
            disabled={!ready || remaining.length === 0}
            onValueChange={(agent) => void update([...order, agent])}
          >
            <SelectTrigger size="sm" className="min-w-32" aria-labelledby={labelId}>
              <SelectValue
                placeholder={t('components.settings.nativeChat.usageLimitHandOffAdd', 'Add agent')}
              />
            </SelectTrigger>
            <SelectContent>
              {remaining.map((agent) => (
                <SelectItem key={agent} value={agent}>
                  <AgentIcon agent={agent} size={14} />
                  {agentName(agent)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />
      {order.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          {t(
            'components.settings.nativeChat.usageLimitHandOffEmpty',
            'Off. Chats wait for the limit to reset.'
          )}
        </p>
      ) : (
        <ol className="flex flex-wrap gap-1.5">
          {order.map((agent, index) => (
            <li
              key={agent}
              className="inline-flex items-center gap-1.5 rounded-md border border-border/50 bg-muted/35 py-1 pl-2 pr-1 text-xs text-foreground/80"
            >
              <span className="tabular-nums text-muted-foreground">{index + 1}</span>
              {isTuiAgent(agent) ? <AgentIcon agent={agent} size={14} /> : null}
              <span>{agentName(agent)}</span>
              <Button
                size="icon-xs"
                variant="ghost"
                disabled={!ready}
                onClick={() => void update(order.filter((entry) => entry !== agent))}
                aria-label={t(
                  'components.settings.nativeChat.usageLimitHandOffRemove',
                  'Remove {{agent}}',
                  {
                    agent: agentName(agent)
                  }
                )}
                className="size-4 shrink-0"
              >
                <X className="size-3" />
              </Button>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
