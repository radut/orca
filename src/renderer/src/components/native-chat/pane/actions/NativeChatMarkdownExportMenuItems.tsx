import { ClipboardCopy, FileDown } from 'lucide-react'
import { ContextMenuItem, ContextMenuShortcut } from '@/components/ui/context-menu'
import { DropdownMenuItem, DropdownMenuShortcut } from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { useOptionalShortcutLabel } from '@/lib/keyboard/useShortcutLabel'
import {
  canSaveNativeChatMarkdown,
  exportNativeChatMarkdown,
  type NativeChatMarkdownSubject
} from './native-chat-markdown-export'

/** Export as Markdown and Copy as Markdown, for a chat tab's menu or the chat's own. */
export function NativeChatMarkdownExportMenuItems({
  subject,
  menuKind
}: {
  subject: NativeChatMarkdownSubject
  menuKind: 'context' | 'dropdown'
}): React.JSX.Element {
  const t = useTranslate()
  const shortcut = useOptionalShortcutLabel('chat.exportMarkdown')
  const Item = menuKind === 'context' ? ContextMenuItem : DropdownMenuItem
  const Shortcut = menuKind === 'context' ? ContextMenuShortcut : DropdownMenuShortcut
  return (
    <>
      {canSaveNativeChatMarkdown() ? (
        <Item onSelect={() => void exportNativeChatMarkdown(subject, 'save')}>
          <FileDown className="size-3.5 shrink-0" />
          {t('components.native-chat.markdownExport.exportAction', 'Export as Markdown…')}
          {shortcut ? <Shortcut>{shortcut}</Shortcut> : null}
        </Item>
      ) : null}
      <Item onSelect={() => void exportNativeChatMarkdown(subject, 'copy')}>
        <ClipboardCopy className="size-3.5 shrink-0" />
        {t('components.native-chat.markdownExport.copyAction', 'Copy as Markdown')}
      </Item>
    </>
  )
}
