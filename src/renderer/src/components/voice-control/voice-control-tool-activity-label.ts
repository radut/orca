import { translate } from '@/i18n/i18n'
import {
  BROADCAST_TOOL_NAME,
  CLICK_ELEMENT_TOOL_NAME,
  DESCRIBE_SCREEN_TOOL_NAME,
  LIST_AGENTS_TOOL_NAME,
  MESSAGE_AGENT_TOOL_NAME,
  NAVIGATE_UI_TOOL_NAME,
  OPEN_URL_TOOL_NAME,
  READ_TERMINAL_TOOL_NAME,
  RUN_COMMAND_TOOL_NAME,
  SEE_SCREEN_TOOL_NAME,
  START_AGENT_TOOL_NAME,
  TYPE_INTO_TOOL_NAME
} from '#shared/voice-control-types'

/**
 * The pill's one-line narration of a tool dispatch. Main sends the tool name and the
 * resolved agent's spoken name; the copy lives here so it is localized and so
 * model-facing tool output strings can never leak into the UI. Unknown tools are
 * internal diagnostics (roster snapshot, sideband notes) — null hides them.
 */
export function toolActivityLabel(tool: string, target?: string): string | null {
  switch (tool) {
    case LIST_AGENTS_TOOL_NAME:
      return translate(
        'auto.components.voice.control.voice.control.tool.activity.label.3581471fab',
        'Checking the roster…'
      )
    case MESSAGE_AGENT_TOOL_NAME:
      return target
        ? translate('voiceControl.toolActivity.waitingForReply', 'Waiting for {{name}} to reply…', {
            name: target
          })
        : null
    case START_AGENT_TOOL_NAME:
      return target
        ? translate('voiceControl.toolActivity.startingAgent', 'Starting an agent in {{name}}…', {
            name: target
          })
        : null
    case BROADCAST_TOOL_NAME:
      return translate(
        'voiceControl.toolActivity.broadcastWaiting',
        'Broadcast sent — waiting for replies…'
      )
    case NAVIGATE_UI_TOOL_NAME:
      return target
        ? translate('voiceControl.toolActivity.navigatingTo', 'Navigating to {{name}}…', {
            name: target
          })
        : null
    case DESCRIBE_SCREEN_TOOL_NAME:
      return translate('voiceControl.toolActivity.lookingAtScreen', 'Looking at your screen…')
    case SEE_SCREEN_TOOL_NAME:
      return translate('voiceControl.toolActivity.readingScreen', 'Reading the screen…')
    case CLICK_ELEMENT_TOOL_NAME:
      return target
        ? translate('voiceControl.toolActivity.clicking', 'Clicking {{name}}…', { name: target })
        : null
    case TYPE_INTO_TOOL_NAME:
      return target
        ? translate('voiceControl.toolActivity.typingInto', 'Typing into {{name}}…', {
            name: target
          })
        : null
    case READ_TERMINAL_TOOL_NAME:
      return translate('voiceControl.toolActivity.readingTerminal', 'Reading the terminal…')
    case RUN_COMMAND_TOOL_NAME:
      return translate('voiceControl.toolActivity.runningCommand', 'Running a command…')
    case OPEN_URL_TOOL_NAME:
      return target
        ? translate('voiceControl.toolActivity.opening', 'Opening {{name}}…', { name: target })
        : null
    default:
      return null
  }
}
