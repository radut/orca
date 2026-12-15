import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import type { SlashCommandSuggestion } from '../../../../../../shared/native-chat/input/commands/native-chat-slash-commands'
import { withNativeChatOrcaCommands } from '../../../../../../shared/native-chat/input/commands/native-chat-orca-commands'

/** Orca’s /resume, /usage, /fork and /export rows in this app’s words. */
export function withNativeChatResumeCommand(
  commands: readonly SlashCommandSuggestion[],
  accountUsage = false,
  fork = false,
  t: Translate = translate,
  exportMarkdown = false,
  reload = false
): SlashCommandSuggestion[] {
  return withNativeChatOrcaCommands(commands, {
    resume: t('components.native-chat.resumeCommand.description', 'Open Agent Session History'),
    resumeArgumentHint: t('components.native-chat.resumeCommand.argumentHint', '[search]'),
    ...(accountUsage
      ? {
          usage: t(
            'components.native-chat.usage.description',
            'Show usage for this chat’s Codex account'
          )
        }
      : {}),
    ...(fork
      ? {
          fork: t(
            'components.native-chat.fork.commandDescription',
            'Fork this chat from its latest response'
          )
        }
      : {}),
    ...(exportMarkdown
      ? {
          export: t(
            'components.native-chat.markdownExport.commandDescription',
            'Export this chat as Markdown'
          ),
          exportArgumentHint: t('components.native-chat.markdownExport.argumentHint', '[file name]')
        }
      : {}),
    ...(reload
      ? {
          reload: t(
            'components.native-chat.reloadCommand.description',
            'Reload skills from disk without restarting'
          )
        }
      : {})
  })
}
