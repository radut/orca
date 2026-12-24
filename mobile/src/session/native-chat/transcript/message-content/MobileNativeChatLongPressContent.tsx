import type { ComponentProps, ReactNode } from 'react'
import { Pressable, View, type GestureResponderEvent } from 'react-native'
import { LONG_PRESS_SELECTS_WORDS } from '../../../../platform/text-selection/inline-text-selection'

// A press that starts on selectable words, not a link or control: the page's own selection owns it.
function startsOnWords(event: GestureResponderEvent): boolean {
  const target: unknown = event.target
  if (!LONG_PRESS_SELECTS_WORDS || !(target instanceof Element)) {
    return false
  }
  const style = getComputedStyle(target)
  const select = style.getPropertyValue('-webkit-user-select') || style.userSelect
  return select !== 'none' && target.closest('a,[role="link"],[role="button"]') === null
}

// Long-press opens the message's actions, except on words on the phone page outside Android, which it
// selects. Screen readers reach that menu through the message's own "More actions" button
// (MobileNativeChatMessageMeta), so this stays out of the accessibility tree.
export function MobileNativeChatLongPressContent({
  onLongPress,
  style,
  around,
  children
}: {
  onLongPress?: () => void
  style: ComponentProps<typeof View>['style']
  /** Draws beside the bubble, such as a failed post's red !. */
  around?: (bubble: React.JSX.Element) => React.JSX.Element
  children: ReactNode
}): React.JSX.Element {
  const bubble = onLongPress ? (
    // Not one accessible element: screen readers keep reaching the text and controls inside, such as an
    // attached image's button.
    <Pressable
      onLongPress={(event) => (startsOnWords(event) ? undefined : onLongPress())}
      accessible={false}
      style={style}
    >
      {children}
    </Pressable>
  ) : (
    <View style={style}>{children}</View>
  )
  return around ? around(bubble) : bubble
}
