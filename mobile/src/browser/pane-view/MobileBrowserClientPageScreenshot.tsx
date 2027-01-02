import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Image, Pressable, Text, View } from 'react-native'
import { ChevronLeft, RotateCw } from 'lucide-react-native'
import { useMobileTranslation, useMobileUiLocale } from '../../i18n/use-mobile-translation'
import { intlLocaleFor, uiDateTimeFormat } from '../../i18n/ui-intl-locale'
import { CLOCK_TIME } from '../../../../src/shared/i18n/regional-date-time-format'
import { MobileStateView } from '../../components/feedback/MobileStateView'
import { feedback, spacing, type } from '../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import { browserPageScreenshot } from '../page-interaction/mobile-browser-command-operations'
import { useMobileBrowserRequest } from '../page-interaction/use-mobile-browser-request'

type Capture = { uri: string; capturedAt: number }

/** A read-only still of a page a desktop draws, captured there and relayed by the host. */
export function MobileBrowserClientPageScreenshot({
  client,
  worktreeId,
  browserPageId,
  device,
  bottomInset,
  connected,
  onToast,
  onBack
}: {
  client: RpcClient | null
  worktreeId: string
  browserPageId: string
  device: string | null
  bottomInset: number
  connected: boolean
  onToast: (message: string) => void
  onBack: () => void
}) {
  const t = useMobileTranslation()
  const locale = useMobileUiLocale()
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  const busyRef = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [capture, setCapture] = useState<Capture | null>(null)
  const { sendBrowserRequest } = useMobileBrowserRequest({
    busyRef,
    client,
    connected,
    onToast,
    pageId: browserPageId,
    setBusy,
    setError,
    worktreeId
  })
  const refresh = useCallback(async () => {
    if (busyRef.current) {
      return
    }
    const shot = await sendBrowserRequest(
      async (rpc, page, options) =>
        browserPageScreenshot.interpret(
          await browserPageScreenshot.request(rpc, { ...page, format: 'jpeg' }, options)
        ),
      // The desktop captures, then the host relays the image: slower than a page command.
      { showBusy: true, timeoutMs: 30_000 }
    )
    if (shot) {
      setCapture({
        uri: `data:image/${shot.format};base64,${shot.data}`,
        capturedAt: Date.now()
      })
    }
  }, [sendBrowserRequest])
  useEffect(() => {
    void refresh()
  }, [refresh])
  const time = capture
    ? uiDateTimeFormat(CLOCK_TIME, intlLocaleFor(locale)).format(capture.capturedAt)
    : null
  const caption = time
    ? device
      ? t('browser.clientHost.screenshotFromNamed', 'From {{device}} at {{time}}', { device, time })
      : t('browser.clientHost.screenshotAt', 'Captured at {{time}}', { time })
    : t('browser.clientHost.screenshotCapturing', 'Capturing…')
  return (
    <View style={styles.root}>
      <View style={styles.bar}>
        <Pressable
          onPress={onBack}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('common.back', 'Back')}
          style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
        >
          <ChevronLeft size={22} color={colors.textPrimary} />
        </Pressable>
        <Text style={styles.caption} numberOfLines={1}>
          {/* A failed refresh keeps the last still and says why here. */}
          {error && capture ? error : caption}
        </Text>
        <Pressable
          onPress={() => void refresh()}
          disabled={busy}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('browser.clientHost.refreshScreenshot', 'Refresh screenshot')}
          accessibilityState={{ disabled: busy, busy }}
          style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
        >
          {busy ? (
            <ActivityIndicator size="small" color={colors.textSecondary} />
          ) : (
            <RotateCw size={20} color={colors.textPrimary} />
          )}
        </Pressable>
      </View>
      {capture ? (
        <Image
          source={{ uri: capture.uri }}
          style={[styles.image, { marginBottom: bottomInset }]}
          resizeMode="contain"
          accessibilityLabel={caption}
        />
      ) : error ? (
        <MobileStateView
          title={t('browser.clientHost.screenshotFailed', "Couldn't get a screenshot")}
          message={error}
          action={{ label: t('common.retry', 'Retry'), onPress: () => void refresh() }}
          bottomInset={bottomInset}
        />
      ) : (
        <MobileStateView loading title={caption} bottomInset={bottomInset} />
      )}
    </View>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  root: { flex: 1, backgroundColor: colors.bgBase },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs
  },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: feedback.pressedOpacity },
  caption: { ...type.meta, flex: 1, color: colors.textSecondary, textAlign: 'center' },
  image: { flex: 1, width: '100%' }
}))
