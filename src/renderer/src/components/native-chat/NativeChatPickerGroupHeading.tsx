import { RotateCcw } from 'lucide-react'
import { useTranslate, type Translate } from '@/i18n/use-translate'

const GROUP_HEADINGS = {
  commands: (t: Translate) => t('components.native-chat.composer.commands', 'Commands'),
  skills: (t: Translate) => t('components.native-chat.composer.skills', 'Skills'),
  agents: (t: Translate) => t('components.native-chat.composer.agents', 'Agents'),
  recent: (t: Translate) => t('components.native-chat.composer.recent', 'Recent'),
  bots: (t: Translate) => t('components.native-chat.composer.bots', 'Bots'),
  chats: (t: Translate) => t('components.native-chat.composer.hostChats', 'Chats'),
  terminals: (t: Translate) => t('components.native-chat.composer.hostTerminals', 'Terminals'),
  files: (t: Translate) => t('components.native-chat.composer.files', 'Files')
}

/** A group's heading in the `/` and `@` menus; `onReload` adds a Reload action at its end. */
export function PickerGroupHeading({
  kind,
  onReload
}: {
  kind: keyof typeof GROUP_HEADINGS
  onReload?: () => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="flex items-center justify-between gap-2 px-2 pb-1 pt-1.5">
      <span className="text-2xs font-semibold uppercase tracking-[0.05em] text-muted-foreground">
        {GROUP_HEADINGS[kind](t)}
      </span>
      {onReload ? (
        <button
          type="button"
          // Keeps focus in the message box, as the picker's rows do.
          onPointerDown={(event) => event.preventDefault()}
          onClick={onReload}
          className="flex shrink-0 items-center gap-1 rounded-sm px-1.5 py-0.5 text-2xs text-muted-foreground hover:bg-accent hover:text-accent-foreground"
        >
          <RotateCcw className="size-3" />
          {t('components.native-chat.reloadCommand.action', 'Reload')}
        </button>
      ) : null}
    </div>
  )
}
