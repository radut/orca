import { useState } from 'react'
import { BottomDrawer } from '../components/bottom-drawer/BottomDrawer'
import { MessageBox } from '../components/composer-input/MessageBox'
import { groupFieldStylesSheet } from '../components/composer-input/composer-input-styles'
import { ListGroup } from '../components/list/ListGroup'
import { SheetHeader } from '../components/nav-bar/SheetHeader'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { useThemedStyles } from '../theme/themed-styles'
import { SettingsNote } from './settings-screen-frame'
import {
  normalizeSharedInstructions,
  SHARED_INSTRUCTIONS_MAX_LENGTH
} from '../../../src/shared/agent-instructions/shared-instructions'

const LINES = { min: 6, max: 12 }

/** Edits the host owner's standing instructions; Save writes them to the host. */
export function HostSharedInstructionsSheet({
  visible,
  saved,
  hostName,
  onSave,
  onClose
}: {
  visible: boolean
  saved: string
  hostName: string
  onSave: (text: string) => void
  onClose: () => void
}) {
  return (
    <BottomDrawer visible={visible} onClose={onClose}>
      {visible ? (
        <Form saved={saved} hostName={hostName} onSave={onSave} onClose={onClose} />
      ) : null}
    </BottomDrawer>
  )
}

function Form({
  saved,
  hostName,
  onSave,
  onClose
}: {
  saved: string
  hostName: string
  onSave: (text: string) => void
  onClose: () => void
}) {
  const t = useMobileTranslation()
  const groupFieldStyles = useThemedStyles(groupFieldStylesSheet)
  const [text, setText] = useState(saved)
  const changed = normalizeSharedInstructions(text) !== saved
  return (
    <>
      <SheetHeader
        title={t('settings.hostAgentBehavior.sharedInstructionsTitle', 'Standing instructions')}
        subtitle={hostName}
        leading={{ label: t('common.cancel', 'Cancel'), onPress: onClose }}
        trailing={{
          label: t('common.save', 'Save'),
          disabled: !changed,
          onPress: () => {
            onSave(normalizeSharedInstructions(text))
            onClose()
          }
        }}
      />
      <ListGroup style={groupFieldStyles.underHeader}>
        <MessageBox
          value={text}
          onChangeText={setText}
          placeholder={t(
            'settings.hostAgentBehavior.sharedInstructionsPlaceholder',
            'Answer briefly.\nNever push without asking.'
          )}
          lines={LINES}
          maxLength={SHARED_INSTRUCTIONS_MAX_LENGTH}
          autoFocus
          autoCapitalize="sentences"
          style={groupFieldStyles.lines}
        />
      </ListGroup>
      <SettingsNote>
        {t(
          'settings.hostAgentBehavior.sharedInstructionsCount',
          '{{length}} of {{max}} characters. Applies to new sessions.',
          { length: text.length, max: SHARED_INSTRUCTIONS_MAX_LENGTH }
        )}
      </SettingsNote>
    </>
  )
}
