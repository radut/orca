import { useRef } from 'react'
import type { TextInputInstance } from 'react-native'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { BottomDrawer } from '../../components/bottom-drawer/BottomDrawer'
import { groupFieldStylesSheet } from '../../components/composer-input/composer-input-styles'
import { TextField } from '../../components/composer-input/TextField'
import { ListGroup, ListRow } from '../../components/list/ListGroup'
import { SheetHeader } from '../../components/nav-bar/SheetHeader'
import { SettingsNote, SettingsSection } from '../../settings/settings-screen-frame'
import { useThemedStyles } from '../../theme/themed-styles'
import type { CloneFailureKind } from './clone-failure-kind'
import { useMobileCloneProject } from './use-mobile-clone-project'

// Clone a repository onto the paired host: Cancel · Clone a project · Clone over URL, folder and location.
export function CloneProjectDrawer(props: {
  visible: boolean
  client: RpcClient | null
  onClose: () => void
  onCloned: (repoId: string) => void
}) {
  const t = useMobileTranslation()
  const groupFieldStyles = useThemedStyles(groupFieldStylesSheet)
  const folderRef = useRef<TextInputInstance>(null)
  const clone = useMobileCloneProject({
    client: props.client,
    visible: props.visible,
    onCloned: props.onCloned
  })
  const close = () => {
    if (!clone.cloning) {
      props.onClose()
    }
  }
  const headline: Record<CloneFailureKind, string> = {
    auth: t(
      'components.cloneProjectDrawer.authFailed',
      "The server couldn't sign in to this repository. Set up its Git credentials or SSH key on the server, then try again."
    ),
    exists: t(
      'components.cloneProjectDrawer.folderTaken',
      'That folder already exists on the server. Pick another folder name.'
    ),
    'invalid-url': t(
      'components.cloneProjectDrawer.invalidUrl',
      "This doesn't look like a Git repository URL the server can reach."
    ),
    'missing-repo-path': t(
      'components.cloneProjectDrawer.missingRepoPath',
      'Add the repository to the URL, such as https://github.com/owner/repo or git@github.com:owner/repo.git.'
    ),
    other: t('components.cloneProjectDrawer.failed', 'Clone failed')
  }
  const failure = clone.failure
  const suggested = clone.suggestedFolderName
  return (
    <BottomDrawer visible={props.visible} dismissible={!clone.cloning} onClose={close}>
      <SheetHeader
        title={t('components.cloneProjectDrawer.title', 'Clone a project')}
        leading={{ label: t('common.cancel', 'Cancel'), onPress: close, disabled: clone.cloning }}
        trailing={{
          label: t('components.cloneProjectDrawer.clone', 'Clone'),
          onPress: () => void clone.clone(),
          disabled: !clone.canClone,
          busy: clone.cloning
        }}
      />
      <ListGroup style={groupFieldStyles.underHeader}>
        <TextField
          key="url"
          value={clone.draft.url}
          onChangeText={clone.setUrl}
          placeholder={t('components.cloneProjectDrawer.url', 'https://github.com/owner/repo.git')}
          accessibilityLabel={t('components.cloneProjectDrawer.urlLabel', 'Repository URL')}
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          returnKeyType="next"
          editable={!clone.cloning}
          onBlur={clone.onUrlBlur}
          onSubmitEditing={() => folderRef.current?.focus()}
          style={groupFieldStyles.line}
        />
        <TextField
          key="folder"
          inputRef={folderRef}
          label={t('components.cloneProjectDrawer.folderName', 'Folder')}
          value={clone.draft.folderName}
          onChangeText={clone.setFolderName}
          placeholder={
            clone.defaultFolderName ||
            t('components.cloneProjectDrawer.folderFromUrl', 'From the URL')
          }
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="done"
          editable={!clone.cloning}
          onSubmitEditing={() => void clone.clone()}
          style={groupFieldStyles.line}
        />
        <TextField
          key="location"
          label={t('components.cloneProjectDrawer.location', 'In')}
          value={clone.draft.destination}
          onChangeText={clone.setDestination}
          placeholder={t(
            'components.cloneProjectDrawer.locationPlaceholder',
            'Folder on the server'
          )}
          autoCapitalize="none"
          autoCorrect={false}
          monospace
          editable={!clone.cloning}
          style={groupFieldStyles.line}
        />
      </ListGroup>
      {clone.cloning ? (
        <SettingsNote>
          {t(
            'components.cloneProjectDrawer.cloning',
            'Cloning on the server… a large repository can take a few minutes.'
          )}
        </SettingsNote>
      ) : failure ? (
        <SettingsNote error>
          {failure.detail ? `${headline[failure.kind]}\n${failure.detail}` : headline[failure.kind]}
        </SettingsNote>
      ) : (
        <SettingsNote>
          {t(
            'components.cloneProjectDrawer.hint',
            "The server clones with its own Git credentials, into the folder shown. Its project list shows it when it's done."
          )}
        </SettingsNote>
      )}
      {suggested && !clone.cloning ? (
        <SettingsSection>
          <ListRow
            title={t('components.cloneProjectDrawer.useSuggested', 'Use “{{name}}”', {
              name: suggested
            })}
            accent
            onPress={() => clone.setFolderName(suggested)}
          />
        </SettingsSection>
      ) : null}
    </BottomDrawer>
  )
}
