import {
  AGENT_CHAT_PERMISSION_MODE_OPTION_ID,
  isAgentChatPermissionMode,
  type AgentChatPermissionMode
} from '../../../../../../../shared/agent-launch/permissions/agent-chat-permission-mode'
import { TEXT_ACTION_DEFAULT_MODEL } from '../../../../../../../shared/agent-launch/picker/agent-launch-picker-text-action'
import type {
  SessionOptionDescriptor,
  SessionOptionSelectChoice
} from '../../../../../../../shared/native-chat/input/native-chat-session-options'
import {
  effortLevelUnderUltracode,
  effortSliderLevels,
  ULTRACODE_EFFORT
} from '../../../../../../../shared/native-chat/input/session-options/native-chat-effort-levels'

export type ChatModeStop = AgentChatPermissionMode | 'plan'

// Claude Code's Shift+Tab order; Plan is the interaction mode, kept beside the permission.
const CHAT_MODE_CYCLE: readonly ChatModeStop[] = [
  'ask',
  'accept-edits',
  'plan',
  'auto',
  'full-access'
]

export type SessionOptionWrite = { id: string; value: string }

/** The stop after the current one among those this chat offers, and the writes that reach it. */
export function nextChatModeStop(args: {
  modes: readonly AgentChatPermissionMode[]
  current: string | undefined
  reported: string | undefined
  /** The interaction-mode descriptor, where the chat has one. */
  interaction: SessionOptionDescriptor | undefined
}): { stop: ChatModeStop; writes: SessionOptionWrite[] } | null {
  const { interaction } = args
  const planOn = interaction?.kind.type === 'select' && interaction.kind.currentValue === 'plan'
  const planSettable = interaction?.kind.type === 'select' && interaction.settable
  if (planOn && !planSettable) {
    return null
  }
  const stops = CHAT_MODE_CYCLE.filter((stop) =>
    stop === 'plan' ? planSettable : args.modes.includes(stop)
  )
  if (stops.length < 2) {
    return null
  }
  // Own runs the mode the agent reports; an unnamed one starts the cycle from its first stop.
  const permission = isAgentChatPermissionMode(args.current)
    ? args.current
    : isAgentChatPermissionMode(args.reported)
      ? args.reported
      : undefined
  const at = planOn ? 'plan' : permission
  const stop = stops[((at ? stops.indexOf(at) : -1) + 1) % stops.length]
  if (stop === 'plan') {
    return { stop, writes: [{ id: 'interactionMode', value: 'plan' }] }
  }
  return {
    stop,
    writes: [
      ...(planOn ? [{ id: 'interactionMode', value: 'default' }] : []),
      ...(stop === args.current ? [] : [{ id: AGENT_CHAT_PERMISSION_MODE_OPTION_ID, value: stop }])
    ]
  }
}

/** The effort level one slider stop up or down; none past either end, nor from an unknown level. */
export function steppedEffortLevel(
  descriptor: SessionOptionDescriptor,
  direction: 1 | -1
): SessionOptionSelectChoice | null {
  if (descriptor.kind.type !== 'select') {
    return null
  }
  const { stops } = effortSliderLevels(descriptor.kind.choices)
  const current = descriptor.kind.currentValue
  if (current === ULTRACODE_EFFORT) {
    const under = direction < 0 ? effortLevelUnderUltracode(stops, undefined) : undefined
    return stops.find((stop) => stop.value === under) ?? null
  }
  // As the slider shows it: no level chosen sits on the agent's own default.
  const index = stops.findIndex((stop) => stop.value === (current ?? TEXT_ACTION_DEFAULT_MODEL))
  return index === -1 ? null : (stops[index + direction] ?? null)
}
