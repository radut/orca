import { Fragment, useContext, useMemo } from 'react'
import { Text } from 'react-native'
import { outputWebLinkSegments } from '../../../../../src/shared/terminal/links/output-web-link-segments'
import { themedStyleSheet, useThemedStyles } from '../../../theme/themed-styles'
import { MarkdownLinkHandlerContext } from './markdown-link-handler'

/** Command output inside a parent Text: web links open like the chat's other links, the rest stays plain.
 *  `full` is the whole output when `shown` is clipped; `cutAtEnd` when `shown` is a prefix the host cut. */
export function MobileOutputLinks({
  shown,
  full,
  cutAtEnd
}: {
  shown: string
  full?: string
  cutAtEnd?: boolean
}) {
  const styles = useThemedStyles(stylesSheet)
  const onOpenLink = useContext(MarkdownLinkHandlerContext)
  const segments = useMemo(
    () => outputWebLinkSegments(shown, full, { cutAtEnd }),
    [shown, full, cutAtEnd]
  )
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
