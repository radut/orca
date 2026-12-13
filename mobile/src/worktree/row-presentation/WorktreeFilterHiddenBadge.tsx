import { Text, View } from 'react-native'
import { useThemedStyles } from '../../theme/themed-styles'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { worktreeListRowStylesSheet } from './worktree-list-row-styles'

/** Tags a row listed only because it is the active workspace while sidebar filters hide it. */
export function WorktreeFilterHiddenBadge(): React.JSX.Element {
  const styles = useThemedStyles(worktreeListRowStylesSheet)
  const t = useMobileTranslation()
  return (
    <View
      style={styles.folderBadge}
      accessibilityLabel={t(
        'components.worktreeListRow.filterHiddenHint',
        'Hidden by sidebar filters'
      )}
    >
      <Text style={styles.folderBadgeText}>
        {t('components.worktreeListRow.filterHidden', 'Hidden')}
      </Text>
    </View>
  )
}
