import { useId, useState } from 'react'
import { Text, View } from 'react-native'
import { tuiAgentDisplayName } from '../../../../../../src/shared/agent-launch/catalog/tui-agent-display-names'
import { formatContextTokenCount } from '../../../../../../src/shared/native-chat/native-chat-context-usage-summary'
import type { NativeChatNoticeLook } from '../../../../../../src/shared/native-chat/transcript/notices/native-chat-notice'
import { INLINE_TEXT_SELECTION } from '../../../../platform/text-selection/inline-text-selection'
import { useThemedStyles } from '../../../../theme/themed-styles'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import { MONO_SIZE, scaledType } from '../messages/mobile-native-chat-message-styles'
import { MobileNativeChatOwnedScrollView } from '../viewport/MobileNativeChatOwnedScrollView'
import { toolStylesSheet } from '../tool-results/mobile-native-chat-tool-styles'
import { MobileNativeChatNoticeDisclosure } from './MobileNativeChatNoticeDisclosure'

/** What the first turn after a harness switch carried; opens to the exact text the new agent read. */
export function MobileNativeChatContextHandoffRow({
  look,
  fontScale,
  onLongPress
}: {
  look: Extract<NativeChatNoticeLook, { kind: 'context-handoff' }>
  fontScale: number
  onLongPress?: () => void
}): React.JSX.Element {
  const t = useMobileTranslation()
  const toolStyles = useThemedStyles(toolStylesSheet)
  const [expanded, setExpanded] = useState(false)
  const detailId = useId()
  const summary = t(
    'chat.notice.contextHandoff',
    'Context handed off from {{from}} ({{count}} turns, ~{{tokens}} tokens)',
    {
      from: tuiAgentDisplayName(look.fromAgent) ?? look.fromAgent,
      count: look.turns,
      tokens: formatContextTokenCount(look.tokens),
      defaultValue_one: 'Context handed off from {{from}} ({{count}} turn, ~{{tokens}} tokens)'
    }
  )
  const notes = [
    look.omittedTurns > 0
      ? t('chat.notice.contextHandoffOmitted', '{{count}} earlier turns left out', {
          count: look.omittedTurns,
          defaultValue_one: '{{count}} earlier turn left out'
        })
      : null,
    look.fullRecord ? t('chat.notice.contextHandoffFullRecord', 'Full chat shared as a file') : null
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <View>
      <MobileNativeChatNoticeDisclosure
        summary={summary}
        expanded={expanded}
        fontScale={fontScale}
        onPress={() => setExpanded((open) => !open)}
        onLongPress={onLongPress}
      />
      {expanded ? (
        <MobileNativeChatOwnedScrollView
          positionKey={detailId}
          style={[toolStyles.codeBox, toolStyles.codeScroll]}
          nestedScrollEnabled
          keyboardShouldPersistTaps="handled"
        >
          <Text
            selectable={INLINE_TEXT_SELECTION}
            style={[toolStyles.codeText, scaledType(MONO_SIZE, fontScale)]}
          >
            {notes ? `${notes}\n\n${look.text}` : look.text}
          </Text>
        </MobileNativeChatOwnedScrollView>
      ) : null}
    </View>
  )
}
