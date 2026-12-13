import { Fragment, useContext, useMemo } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { Keyboard } from 'lucide-react-native'
import type { CodeBlockRunState } from '../../../../../src/shared/code-block-terminal-run'
import { codeBlockRunOutputSegments } from '../../../../../src/shared/code-block-run-output-links'
import { MarkdownLinkHandlerContext } from '../links/markdown-link-handler'
import { useMobileTranslation } from '../../../i18n/use-mobile-translation'
import { pressedStyle, radii, spacing, typography } from '../../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../../theme/themed-styles'
import { useMobileColors } from '../../../theme/use-mobile-color-scheme'
import { scaledMarkdownText } from '../mobile-markdown-styles'

/** A Play run's output, under its code block. */
export function MobileCodeBlockRunOutput({
  state,
  textScale,
  onInteract
}: {
  state: CodeBlockRunState
  textScale: number
  /** Opens the live run's terminal with the terminal keyboard; null when there is none to open. */
  onInteract: (() => void) | null
}) {
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  const t = useMobileTranslation()
  const waiting = state.status === 'running' && state.waiting === true
  const status =
    state.status === 'running'
      ? waiting
        ? t('components.markdownBlocks.runWaiting', 'Waiting for input')
        : t('components.markdownBlocks.runRunning', 'Running…')
      : state.status === 'done'
        ? t('components.markdownBlocks.runExited', 'Exit {{code}}', { code: state.exitCode })
        : state.reason === 'timeout'
          ? t('components.markdownBlocks.runTimedOut', 'Stopped after running too long')
          : state.reason === 'closed'
            ? t('components.markdownBlocks.runClosed', 'The terminal closed before it finished')
            : (state.message ?? t('components.markdownBlocks.runFailed', 'Could not run it'))
  const onOpenLink = useContext(MarkdownLinkHandlerContext)
  const segments = useMemo(() => codeBlockRunOutputSegments(state.output), [state.output])
  const failed = state.status === 'failed' || (state.status === 'done' && state.exitCode !== 0)
  const interactLabel = t('components.markdownBlocks.runInteract', 'Interact')
  return (
    // Tapping anywhere on a live run opens its terminal too, as Interact does; its links and button stay separate to screen readers.
    <Pressable
      style={styles.root}
      accessible={false}
      disabled={!onInteract}
      onPress={onInteract ?? undefined}
    >
      {state.output ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <Text selectable style={[styles.output, scaledMarkdownText(styles.output, textScale)]}>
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
          </Text>
        </ScrollView>
      ) : null}
      <View style={styles.statusRow}>
        <Text
          style={[styles.status, failed && styles.statusFailed, waiting && styles.statusWaiting]}
        >
          {status}
        </Text>
        {onInteract ? (
          <Pressable
            style={({ pressed }) => [styles.interact, pressed && pressedStyle]}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={interactLabel}
            onPress={onInteract}
          >
            <Keyboard size={14} color={colors.textPrimary} />
            <Text style={styles.interactText}>{interactLabel}</Text>
          </Pressable>
        ) : null}
      </View>
    </Pressable>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  root: {
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderSubtle
  },
  output: {
    fontFamily: typography.monoFamily,
    fontSize: 12,
    lineHeight: 17,
    color: colors.textSecondary
  },
  link: {
    textDecorationLine: 'underline',
    textDecorationColor: colors.textMuted
  },
  status: {
    fontSize: 12,
    color: colors.textMuted
  },
  statusFailed: {
    color: colors.statusRed
  },
  statusWaiting: {
    color: colors.textPrimary,
    fontWeight: '600'
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm
  },
  interact: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: 32,
    paddingHorizontal: spacing.md,
    borderRadius: radii.control,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderSubtle
  },
  interactText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary
  }
}))
