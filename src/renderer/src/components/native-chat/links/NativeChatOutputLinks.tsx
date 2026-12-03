import React from 'react'
import { outputWebLinkSegments } from '../../../../../shared/text/output-web-link-segments'
import { useNativeChatLinkClick } from './actions/native-chat-link-click-context'

/** Command output inside a <pre>: web links open like the chat's other links, the rest stays plain text.
 *  `full` is the whole output when `shown` is clipped. */
export function NativeChatOutputLinks({
  shown,
  full
}: {
  shown: string
  full?: string
}): React.JSX.Element {
  const onLinkClick = useNativeChatLinkClick()
  const segments = React.useMemo(() => outputWebLinkSegments(shown, full), [shown, full])
  return (
    <>
      {segments.map((segment) =>
        segment.url ? (
          <a
            key={segment.start}
            href={segment.url}
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-2"
            onClick={(event) => {
              event.stopPropagation()
              onLinkClick?.(event, segment.url)
            }}
          >
            {segment.text}
          </a>
        ) : (
          <React.Fragment key={segment.start}>{segment.text}</React.Fragment>
        )
      )}
    </>
  )
}
