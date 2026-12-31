import { ConfirmContent } from '../../components/sheets/ConfirmModal'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'

/** Desktop's Remove project confirm: Orca forgets the project on that computer; its files stay. */
export function ProjectRemoveConfirmSheet(props: {
  projectName: string
  hostName: string
  /** The server's capabilities are still being read, so whether it can remove is not known yet. */
  waiting?: boolean
  onCancel: () => void
  onRemove: () => void
}) {
  const { projectName, hostName, waiting = false, onCancel, onRemove } = props
  const t = useMobileTranslation()
  return (
    <ConfirmContent
      title={t('hostScreen.removeProject.title', 'Remove {{name}}?', { name: projectName })}
      message={[
        t(
          'hostScreen.removeProject.message',
          'Removes this project from Orca on {{host}}. Its open terminals are closed.',
          { host: hostName }
        ),
        t(
          'hostScreen.removeProject.filesNote',
          'Files stay on disk, so you can add it again later.'
        )
      ]}
      confirmLabel={t('common.remove', 'Remove')}
      confirmInSheet={{ ready: !waiting, busy: false }}
      destructive
      onConfirm={onRemove}
      onCancel={onCancel}
    />
  )
}
