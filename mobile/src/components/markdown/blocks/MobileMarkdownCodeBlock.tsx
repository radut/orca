import { Ellipsis, Play, TextWrap } from 'lucide-react-native'
import { memo, useContext, useId, useMemo } from 'react'
import { Pressable, Text, View } from 'react-native'
import { NATIVE_CHAT_CODE_DATASET } from '../../../../../src/shared/native-chat/input/quotes/native-chat-quote-selection'
import { useMobileTranslation } from '../../../i18n/use-mobile-translation'
import { highlightMobileCode } from '../../../files/session-documents/mobile-file-syntax'
import {
  MobileNativeChatMarkdownRowKeyContext,
  useMobileNativeChatDisclosure
} from '../../../session/native-chat/transcript/viewport/mobile-native-chat-disclosure-store'
import { pressedStyle } from '../../../theme/mobile-theme'
import { useMobileColors } from '../../../theme/use-mobile-color-scheme'
import { MobileSyntaxSegments } from '../../code-presentation/MobileSyntaxSegments'
import {
  chatActionIcon,
  MobileSourceCopyButton,
  paddedIconButton
} from '../../code-presentation/MobileSourceCopyButton'
import { scaledMarkdownText, stylesSheet } from '../mobile-markdown-styles'
import { MarkdownText } from '../mobile-markdown-text'
import { MobileMarkdownEdgeFadeScroll } from './MobileMarkdownEdgeFadeScroll'
import { useThemedStyles } from '../../../theme/themed-styles'
import {
  codeBlockTerminalScript,
  unlabeledCodeBlockShellScript,
  type CodeBlockScript
} from '../../../../../src/shared/code-block-terminal-script'
import {
  MobileCodeBlockRunContext,
  startMobileCodeBlockRun,
  useMobileCodeBlockRun
} from './mobile-code-block-run'
import { MobileCodeBlockRunOutput } from './MobileCodeBlockRunOutput'
import { showPageSafeAlert } from '../../../platform/alerts/page-safe-alert'

// Play is the block's main action, so it gets a full 32 pt target beside the 24 pt wrap toggle.
const RUN_BUTTON_SIZE = { width: 32, height: 32 }

const CODE_PROPS = { dataSet: NATIVE_CHAT_CODE_DATASET }

export const MobileMarkdownCodeBlock = memo(function MobileMarkdownCodeBlock({
  code,
  language,
  codeText,
  textScale,
  sourceLine,
  fadeColor,
  streaming = false
}: {
  code: string
  language: string | undefined
  /** The ramp's code size and leading. */
  codeText: { fontSize: number; lineHeight: number }
  textScale: number
  /** The fence's line in the message; with the chat row it names this block's wrap choice. */
  sourceLine?: number
  /** The ramp's opaque ground where long lines scroll on; transparent draws no fade. */
  fadeColor: string
  /** Defer full lowlight highlighting while an open code fence is actively streaming tokens. */
  streaming?: boolean
}) {
  const colors = useMobileColors()
  const styles = useThemedStyles(stylesSheet)
  const t = useMobileTranslation()
  // In chat the transcript keeps the wrap choice, never persisted; elsewhere it is local.
  const rowKey = useContext(MobileNativeChatMarkdownRowKeyContext)
  const runOffer = useContext(MobileCodeBlockRunContext)
  const run = runOffer === 'outdated' ? null : runOffer
  const command = useMemo(
    () => (runOffer ? codeBlockTerminalScript(code, language) : null),
    [runOffer, code, language]
  )
  // An unlabeled block that reads like commands runs only from its menu, never from Play.
  const shellGuess = useMemo(
    () => (run && !language ? unlabeledCodeBlockShellScript(code) : null),
    [run, code, language]
  )
  const fallbackKey = useId()
  const runKey = `${run?.scope ?? ''}:${rowKey && sourceLine !== undefined ? `${rowKey}:${sourceLine}` : fallbackKey}`
  const runState = useMobileCodeBlockRun(runKey)
  const runHandle = runState?.status === 'running' ? runState.terminal?.handle : undefined
  const runTerminal = run?.terminal
  const [wrapped, setWrapped] = useMobileNativeChatDisclosure(
    rowKey && sourceLine !== undefined ? `code-wrap:${rowKey}:${sourceLine}` : undefined,
    false
  )
  const segments = useMemo(
    () =>
      !streaming && language ? highlightMobileCode(code, language.toLowerCase()).segments : null,
    [code, language, streaming]
  )
  const metrics = [styles.codeText, codeText, scaledMarkdownText(codeText, textScale)]
  const lines = (
    <MarkdownText
      selectable
      {...CODE_PROPS}
      style={[metrics, styles.codeLines, wrapped && styles.codeLinesWrapped]}
    >
      {segments ? <MobileSyntaxSegments segments={segments} /> : code}
    </MarkdownText>
  )
  const languageSize = Math.max(styles.codeLanguage.fontSize, codeText.fontSize) * textScale
  const start = (block: CodeBlockScript) => {
    if (run) {
      startMobileCodeBlockRun(runKey, run, block)
    }
  }
  const offerRunAsShell = () => {
    if (!shellGuess) {
      return
    }
    showPageSafeAlert({
      title: t('components.markdownBlocks.runAsShellTitle', 'Run this block as shell commands?'),
      message: shellGuess.script,
      confirm: {
        label: t('components.markdownBlocks.runAsShell', 'Run as shell'),
        onPress: () => start(shellGuess)
      }
    })
  }
  const wrapLabel = wrapped
    ? t('components.markdownBlocks.disableLineWrap', 'Disable line wrap')
    : t('components.markdownBlocks.wrapLines', 'Wrap lines')
  // The language, wrap and copy, as the big chat apps draw a code block: no gutter of line numbers.
  return (
    <View style={styles.codeBlock}>
      <View style={styles.codeHeader}>
        <Text numberOfLines={1} style={[styles.codeLanguage, { fontSize: languageSize }]}>
          {language || t('components.markdownBlocks.codeLabel', 'Code')}
        </Text>
        <View style={styles.codeActions}>
          {command && runOffer === 'outdated' ? (
            <Pressable
              style={({ pressed }) => [
                styles.codeWrapButton,
                RUN_BUTTON_SIZE,
                pressed && pressedStyle
              ]}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t(
                'components.markdownBlocks.runUpdateHost',
                'Update Orca on this computer to run this'
              )}
              onPress={() =>
                showPageSafeAlert({
                  title: t(
                    'components.markdownBlocks.runUpdateHost',
                    'Update Orca on this computer to run this'
                  )
                })
              }
            >
              <Play size={16} color={colors.textMuted} opacity={0.5} />
            </Pressable>
          ) : null}
          {run && command ? (
            <Pressable
              style={({ pressed }) => [
                styles.codeWrapButton,
                RUN_BUTTON_SIZE,
                pressed && pressedStyle
              ]}
              hitSlop={8}
              disabled={runState?.status === 'running'}
              accessibilityRole="button"
              accessibilityLabel={t('components.markdownBlocks.runInTerminal', 'Run')}
              onPress={() => start(command)}
            >
              <Play
                size={16}
                color={runState?.status === 'running' ? colors.textPrimary : colors.textMuted}
              />
            </Pressable>
          ) : null}
          {/* An open fence keeps its buttons from its first line, so the header never grows. */}
          {code || streaming ? (
            <>
              <Pressable
                style={({ pressed }) => [paddedIconButton, pressed && pressedStyle]}
                accessibilityRole="button"
                accessibilityLabel={wrapLabel}
                accessibilityState={{ selected: wrapped }}
                aria-pressed={wrapped}
                onPress={() => setWrapped(!wrapped)}
              >
                <View style={[styles.codeWrapButton, wrapped && styles.codeWrapButtonOn]}>
                  <TextWrap
                    {...chatActionIcon}
                    color={wrapped ? colors.textPrimary : colors.textMuted}
                  />
                </View>
              </Pressable>
              <MobileSourceCopyButton
                text={code}
                padded
                accessibilityLabel={t('components.markdownBlocks.copyCode', 'Copy code')}
              />
            </>
          ) : null}
          {shellGuess ? (
            <Pressable
              style={({ pressed }) => [paddedIconButton, pressed && pressedStyle]}
              accessibilityRole="button"
              accessibilityLabel={t('components.markdownBlocks.moreActions', 'More actions')}
              disabled={runState?.status === 'running'}
              onPress={offerRunAsShell}
            >
              <View style={styles.codeWrapButton}>
                <Ellipsis size={16} color={colors.textMuted} />
              </View>
            </Pressable>
          ) : null}
        </View>
      </View>
      <View style={styles.codeBody}>
        {wrapped ? (
          lines
        ) : (
          <MobileMarkdownEdgeFadeScroll fadeColor={fadeColor}>{lines}</MobileMarkdownEdgeFadeScroll>
        )}
      </View>
      {runState ? (
        <MobileCodeBlockRunOutput
          state={runState}
          textScale={textScale}
          onInteract={runTerminal && runHandle ? () => void runTerminal.open(runHandle) : null}
        />
      ) : null}
    </View>
  )
})
