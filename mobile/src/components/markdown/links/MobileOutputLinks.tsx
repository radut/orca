import { Fragment, useContext, useMemo } from 'react'
import { Text } from 'react-native'
import { outputWebLinkSegments } from '../../../../../src/shared/text/output-web-link-segments'
import { themedStyleSheet, useThemedStyles } from '../../../theme/themed-styles'
import { MarkdownLinkHandlerContext } from './markdown-link-handler'

/** Command output inside a parent Text: web links open like the chat's other links, the rest stays plain.
 *  `full` is the whole output when `shown` is clipped. */
export function MobileOutputLinks({ shown, full }: { shown: string; full?: string }) {
  const styles = useThemedStyles(stylesSheet)
  const onOpenLink = useContext(MarkdownLinkHandlerContext)
  const segments = useMemo(() => outputWebLinkSegments(shown, full), [shown, full])
  return (
    <>
      {segments.map(({ text, start, url }) =>
        url ? (
          <Text
            key={start}
            accessibilityRole="link"
            style={styles.link}
            onPress={() => onOpenLink(url)}
          >
            {text}
          </Text>
        ) : (
          <Fragment key={start}>{text}</Fragment>
        )
      )}
    </>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  link: {
    textDecorationLine: 'underline',
    textDecorationColor: colors.textMuted
  }
}))
