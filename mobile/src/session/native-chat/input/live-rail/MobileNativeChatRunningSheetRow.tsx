import type { ReactNode } from 'react'
import { Pressable, Text, View } from 'react-native'
import { ArrowRightLeft } from 'lucide-react-native'
import { STOP_CIRCLE_SIZE } from './MobileNativeChatStopCircle'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import { feedback, spacing } from '../../../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../../../theme/themed-styles'
import { useMobileColors } from '../../../../theme/use-mobile-color-scheme'
import { liveRailWorkerName } from './mobile-native-chat-live-rail-copy'
import type { LiveRailWorker } from './mobile-native-chat-live-rail-model'

export const SLOT = 20
export const ROW_PAD = spacing.lg
const TIME_WIDTH = 48
const BUTTON_WIDTH = STOP_CIRCLE_SIZE

/** The row button that moves a worker to another computer. */
export function WorkerMoveButton({
  worker,
  onMove
}: {
  worker: LiveRailWorker
  onMove: (worker: LiveRailWorker) => void
}): React.JSX.Element {
  const t = useMobileTranslation()
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t(
        'components.native-chat.workerDock.moveName',
        'Move {{name}} to another computer',
        { name: liveRailWorkerName(worker) }
      )}
      hitSlop={spacing.sm}
      style={({ pressed }) => [styles.move, pressed && styles.pressed]}
      onPress={() => onMove(worker)}
    >
      <ArrowRightLeft size={16} color={colors.textMuted} strokeWidth={2} />
    </Pressable>
  )
}

/** One line of the sheet: glyph, name over detail, time, then the button column every row keeps. */
export function Row({
  glyph,
  title,
  detail,
  detailTone = null,
  time,
  button,
  indent = 0,
  onPress
}: {
  glyph: ReactNode
  title: string
  detail: string | null
  detailTone?: 'amber' | 'red' | null
  time: ReactNode
  button: ReactNode
  indent?: number
  onPress?: () => void
}): React.JSX.Element {
  const styles = useThemedStyles(stylesSheet)
  const words = (
    <View style={styles.words}>
      <Text style={styles.title} numberOfLines={2}>
        {title}
      </Text>
      {detail ? (
        <Text
          style={[
            styles.detail,
            detailTone === 'amber' && styles.amber,
            detailTone === 'red' && styles.red
          ]}
          numberOfLines={1}
        >
          {detail}
        </Text>
      ) : null}
    </View>
  )
  return (
    <View style={[styles.row, indent > 0 && { paddingLeft: ROW_PAD + indent * spacing.lg }]}>
      <View style={styles.slot}>{glyph}</View>
      {onPress ? (
        <Pressable
          accessibilityRole="button"
          style={({ pressed }) => [styles.words, pressed && styles.pressed]}
          onPress={onPress}
        >
          {words}
        </Pressable>
      ) : (
        words
      )}
      <Text
        style={styles.time}
        numberOfLines={1}
        importantForAccessibility="no"
        accessibilityElementsHidden
      >
        {time ?? ''}
      </Text>
      <View style={styles.button}>{button}</View>
    </View>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  row: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingLeft: ROW_PAD,
    paddingRight: spacing.md,
    paddingVertical: spacing.sm
  },
  slot: { width: SLOT, alignItems: 'center' },
  words: { flex: 1, minWidth: 0 },
  title: { color: colors.textPrimary, fontSize: 16, lineHeight: 21, fontWeight: '500' },
  detail: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
  amber: { color: colors.statusAmberText },
  red: { color: colors.statusRed },
  // A floor, not a width: a clock past an hour, or larger text, takes what it needs on one line.
  time: {
    minWidth: TIME_WIDTH,
    flexShrink: 0,
    textAlign: 'right',
    color: colors.textMuted,
    fontSize: 14,
    fontVariant: ['tabular-nums']
  },
  button: { width: BUTTON_WIDTH, alignItems: 'center' },
  move: { padding: spacing.xs },
  pressed: { opacity: feedback.pressedOpacity }
}))
