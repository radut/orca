import type { CopyTranslate as Translate } from '../../i18n/english-translate'
import type {
  AgentSessionReloadPart,
  AgentSessionSkillReloadResult
} from '../options/protocol/agent-session-skill-reload'

function skillsText(part: AgentSessionReloadPart, t: Translate): string {
  return part.status === 'reloaded'
    ? t('components.native-chat.reloadCommand.skillsReloaded', 'Reloaded {{count}} skills.', {
        count: part.count,
        defaultValue_one: 'Reloaded {{count}} skill.'
      })
    : t('components.native-chat.reloadCommand.skillsFailed', 'Couldn’t reload skills.')
}

function outputStylesText(part: AgentSessionReloadPart, t: Translate): string {
  return part.status === 'reloaded'
    ? t(
        'components.native-chat.reloadCommand.outputStylesReloaded',
        'Reloaded {{count}} output styles.',
        {
          count: part.count,
          defaultValue_one: 'Reloaded {{count}} output style.'
        }
      )
    : t('components.native-chat.reloadCommand.outputStylesFailed', 'Couldn’t reload output styles.')
}

/** What `/reload` changed, and what still waits for the agent to restart; desktop and phone share it. */
export function agentSessionSkillReloadNotice(
  result: AgentSessionSkillReloadResult,
  t: Translate
): string {
  if (result.status === 'not-running') {
    return t(
      'components.native-chat.reloadCommand.notRunning',
      'This chat’s agent isn’t running. It reads skills from disk when it next starts.'
    )
  }
  if (result.status === 'unsupported') {
    return t(
      'components.native-chat.reloadCommand.unsupported',
      'This chat can’t reload skills while it runs. They change when its agent restarts.'
    )
  }
  return [
    skillsText(result.skills, t),
    ...(result.outputStyles ? [outputStylesText(result.outputStyles, t)] : []),
    t(
      'components.native-chat.reloadCommand.nextMessage',
      'Changes apply from your next message. Plugins, hooks and MCP servers aren’t reloaded; they change when the agent restarts.'
    )
  ].join(' ')
}

export function agentSessionSkillReloadFailedNotice(t: Translate): string {
  return t(
    'components.native-chat.reloadCommand.failed',
    'Couldn’t reload skills. Try /reload again.'
  )
}

export function agentSessionSkillReloadPendingNotice(t: Translate): string {
  return t('components.native-chat.reloadCommand.pending', 'Reloading skills…')
}
