import { useState } from 'react'
import { Text, View } from 'react-native'
import { Laptop } from 'lucide-react-native'
import { MobileStateButton, MobileStateView } from '../../components/feedback/MobileStateView'
import { MobilePendingButton } from '../../components/controls/MobilePendingButton'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { useMobileCopyFeedback } from '../../platform/clipboard/use-mobile-copy-feedback'
import { openExternalLink } from '../../platform/external-links/external-link'
import { triggerError } from '../../platform/haptics/haptics'
import type { RuntimeMobileSessionBrowserClientHost } from '#shared/remote-runtime/session-graph/runtime-mobile-session-tab-contracts'
import { radii, spacing, type } from '../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import type { MobileCreateBrowser } from '../../session/mobile-browser-create-types'
import { phoneOpenableBrowserUrl } from '../link-open/phone-openable-browser-url'
import { isBlankBrowserUrl } from './browser-url'
import { MobileBrowserClientPageScreenshot } from './MobileBrowserClientPageScreenshot'

/** A page drawn in a paired desktop's own browser: see a still of it, or load it on the host to use it here. */
export function MobileBrowserClientHostState({
  clientHost,
  url,
  client,
  worktreeId,
  browserPageId,
  browserProfileId,
  canScreenshot,
  canLoadHere,
  createBrowser,
  bottomInset,
  connected,
  onToast
}: {
  clientHost: RuntimeMobileSessionBrowserClientHost
  url: string
  client: RpcClient | null
  worktreeId: string
  browserPageId: string | null
  browserProfileId?: string
  canScreenshot: boolean
  canLoadHere: boolean
  createBrowser?: MobileCreateBrowser
  bottomInset: number
  connected: boolean
  onToast: (message: string, durationMs?: number) => void
}) {
  const t = useMobileTranslation()
  const { copyText, copiedText, copiedLabel, copyAnnouncement } = useMobileCopyFeedback()
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  const [viewingScreenshot, setViewingScreenshot] = useState(false)
  const [loadingHere, setLoadingHere] = useState(false)
  const copyableUrl = isBlankBrowserUrl(url) ? null : url
  const externalUrl = phoneOpenableBrowserUrl(url)
  const device = clientHost.deviceName
  const online = !clientHost.offline && client !== null && browserPageId !== null
  const screenshotPageId = online && canScreenshot ? browserPageId : null
  // The host loads it through its own network, so a localhost address works there too.
  const hostLoadableUrl = /^https?:\/\//i.test(url) ? url : null
  const loadHere =
    online && canLoadHere && createBrowser && hostLoadableUrl && browserPageId
      ? { create: createBrowser, url: hostLoadableUrl, browserPageId }
      : null
  if (screenshotPageId && viewingScreenshot) {
    return (
      <MobileBrowserClientPageScreenshot
        client={client}
        worktreeId={worktreeId}
        browserPageId={screenshotPageId}
        device={device}
        bottomInset={bottomInset}
        connected={connected}
        onToast={onToast}
        onBack={() => setViewingScreenshot(false)}
      />
    )
  }
  const title = clientHost.offline
    ? device
      ? t('browser.clientHost.offlineNamed', '{{device}} is offline', { device })
      : t('browser.clientHost.offline', 'The computer showing this page is offline')
    : device
      ? t('browser.clientHost.openOnNamed', 'Showing on {{device}}', { device })
      : t('browser.clientHost.openOn', 'Showing on another computer')
  const openAction = externalUrl
    ? {
        label: t('session.linkActionSheet.openInBrowser', 'Open in system browser'),
        onPress: () => void openExternalLink(externalUrl)
      }
    : null
  const copyAction = copyableUrl
    ? {
        label:
          copiedText === copyableUrl
            ? copiedLabel
            : t('session.linkActionSheet.copyLink', 'Copy link'),
        onPress: () => {
          void copyText(copyableUrl, () => {
            triggerError()
            onToast(t('session.sheets.copyLinkFailed', "Couldn't copy link"), 1500)
          })
        }
      }
    : null
  if (!screenshotPageId && !loadHere) {
    return (
      <>
        {copyAnnouncement}
        <MobileStateView
          icon={Laptop}
          title={title}
          message={externalUrl ?? url}
          action={openAction ?? copyAction}
          secondaryAction={openAction ? copyAction : null}
          bottomInset={bottomInset}
        />
      </>
    )
  }
  const loadHereNote = device
    ? t(
        'browser.clientHost.loadHereNoteNamed',
        'Opens here with your sign-in from {{device}}. Only you can see it, and it closes when you leave.',
        { device }
      )
    : t(
        'browser.clientHost.loadHereNote',
        'Opens here with your sign-in from the other computer. Only you can see it, and it closes when you leave.'
      )
  const runLoadHere = async () => {
    if (!loadHere || loadingHere) {
      return
    }
    setLoadingHere(true)
    try {
      await loadHere.create(loadHere.url, browserProfileId, {
        browserPageId: loadHere.browserPageId,
        onCookies: (copied) => {
          if (copied === null) {
            onToast(
              device
                ? t(
                    'browser.clientHost.signInNotCopiedNamed',
                    "Opened without {{device}}'s sign-in",
                    {
                      device
                    }
                  )
                : t('browser.clientHost.signInNotCopied', 'Opened without the sign-in'),
              2000
            )
          }
        }
      })
    } finally {
      setLoadingHere(false)
    }
  }
  return (
    <>
      {copyAnnouncement}
      <MobileStateView
        icon={Laptop}
        title={title}
        message={externalUrl ?? url}
        bottomInset={bottomInset}
      >
        <View style={styles.asks}>
          {screenshotPageId ? (
            <MobilePendingButton
              label={
                device
                  ? t('browser.clientHost.seeScreenshotNamed', 'See screenshot from {{device}}', {
                      device
                    })
                  : t('browser.clientHost.seeScreenshot', 'See screenshot')
              }
              onPress={() => setViewingScreenshot(true)}
              disabled={loadingHere}
              numberOfLines={0}
              style={styles.primary}
              labelStyle={styles.primaryLabel}
              spinnerColor={colors.bgBase}
            />
          ) : null}
          {loadHere ? (
            <MobilePendingButton
              label={t('browser.clientHost.loadHere', 'Load here')}
              accessibilityHint={loadHereNote}
              pending={loadingHere}
              onPress={() => void runLoadHere()}
              numberOfLines={0}
              style={screenshotPageId ? styles.secondary : styles.primary}
              labelStyle={screenshotPageId ? styles.secondaryLabel : styles.primaryLabel}
              spinnerColor={screenshotPageId ? colors.textSecondary : colors.bgBase}
            />
          ) : null}
          {loadHere ? (
            <Text style={styles.note} importantForAccessibility="no">
              {loadHereNote}
            </Text>
          ) : null}
          {openAction || copyAction ? (
            <View style={styles.links}>
              {openAction ? <MobileStateButton {...openAction} inRow /> : null}
              {copyAction ? <MobileStateButton {...copyAction} inRow /> : null}
            </View>
          ) : null}
        </View>
      </MobileStateView>
    </>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  asks: { alignSelf: 'center', width: '100%', maxWidth: 320, gap: spacing.sm },
  primary: {
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    borderRadius: radii.control,
    backgroundColor: colors.textPrimary
  },
  primaryLabel: { ...type.button, color: colors.bgBase, textAlign: 'center' },
  secondary: {
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    borderRadius: radii.control,
    backgroundColor: colors.bgRaised
  },
  secondaryLabel: { ...type.button, color: colors.textPrimary, textAlign: 'center' },
  note: { ...type.meta, color: colors.textSecondary, textAlign: 'center' },
  links: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs
  }
}))
