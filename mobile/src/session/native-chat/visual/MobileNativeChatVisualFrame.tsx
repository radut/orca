import { memo, useCallback, useEffect, useMemo, useRef, useState, useContext } from 'react'
import { recomputeOn } from '../../../hooks/recompute-on'
import { StyleSheet } from 'react-native'
import {
  buildNativeChatVisualDocument,
  nativeChatVisualThemeMessage,
  newNativeChatVisualChannel,
  readNativeChatVisualFrameMessage
} from '../../../../../src/shared/native-chat/visuals/native-chat-visual-shell'
import { createNativeChatVisualActionGate } from '../../../../../src/shared/native-chat/visuals/native-chat-visual-prompt'
import { createNativeChatVisualHeightGovernor } from '../../../../../src/shared/native-chat/visuals/native-chat-visual-height-governor'
import { openExternalLink } from '../../../platform/external-links/external-link'
import { MobileNativeChatFollowUpSendContext } from '../transcript/follow-up/mobile-native-chat-follow-up-send'
import { MotionView } from '../../../components/motion/css-transition'
import { MOTION_ROLES } from '../../../components/motion/motion-roles'
import { useMotionState } from '../../../components/motion/page-motion'
import { EASE_OUT } from '../../../components/motion/sheet-motion-values'
import {
  MOBILE_NATIVE_CHAT_VISUAL_INLINE_HEIGHT,
  type MobileNativeChatVisualHostMode
} from './mobile-native-chat-visual-host-document'
import { mobileNativeChatVisualTheme } from './mobile-native-chat-visual-theme'
import {
  MOBILE_NATIVE_CHAT_VISUAL_FRAME_PATH,
  mobileNativeChatVisualDocumentMessage
} from './mobile-native-chat-visual-frame-contract'
import { useMobileNativeChatVisualFrameGrant } from './use-mobile-native-chat-visual-frame-grant'
import { useMobileColorScheme } from '../../../theme/use-mobile-color-scheme'

type MobileNativeChatVisualFrameProps = {
  html: string
  hasLocalImages: boolean
  title: string
  mode: MobileNativeChatVisualHostMode
  onFailed: () => void
}

const FADE = { duration: MOTION_ROLES.contentSwap.crossfadeMs, curve: EASE_OUT } as const

export const MobileNativeChatVisualFrame = memo(function MobileNativeChatVisualFrame({
  html,
  hasLocalImages,
  title,
  mode
}: MobileNativeChatVisualFrameProps) {
  const scripted = useMobileNativeChatVisualFrameGrant()
  const allowExternalOrigins = hasLocalImages === false
  const [loaded, setLoaded] = useState(false)
  const onLoad = useCallback(() => setLoaded(true), [])
  // A sealed frame loads only once its remote images have, and its text must not wait for them.
  const arrival = useMotionState({ opacity: loaded || !scripted ? 1 : 0 }, FADE)
  // Held at the full inline height while it loads; a sealed frame runs no script, so it keeps it and scrolls.
  const [fitted, setFitted] = useState(MOBILE_NATIVE_CHAT_VISUAL_INLINE_HEIGHT)
  const inlineHeight = scripted ? fitted : MOBILE_NATIVE_CHAT_VISUAL_INLINE_HEIGHT
  return (
    <MotionView
      ref={arrival.ref}
      style={[
        mode === 'inline' ? { width: '100%', height: inlineHeight } : styles.fullscreen,
        arrival.style
      ]}
    >
      {scripted ? (
        <ScriptedVisualFrame
          {...{ html, allowExternalOrigins, title, onLoad }}
          onHeight={mode === 'inline' ? setFitted : undefined}
        />
      ) : (
        <SealedVisualFrame {...{ html, allowExternalOrigins, title }} />
      )}
    </MotionView>
  )
})

type VisualFrameProps = {
  html: string
  allowExternalOrigins: boolean
  title: string
}

// The shell's frame document has its own opaque origin and policy, so author scripts never run under the page's.
function ScriptedVisualFrame({
  html,
  allowExternalOrigins,
  title,
  onLoad,
  onHeight
}: VisualFrameProps & {
  onLoad: () => void
  /** Inline frames fit the visual's reported height; fullscreen ones fill the screen. */
  onHeight?: (height: number) => void
}) {
  const colorScheme = useMobileColorScheme()
  const frameRef = useRef<HTMLIFrameElement | null>(null)
  const loadedRef = useRef(false)
  // One channel per visual; the document is built at handoff so it paints in the current theme.
  const { channel, gestureKey } = useMemo(
    () =>
      recomputeOn([html, allowExternalOrigins], () => ({
        channel: newNativeChatVisualChannel(),
        gestureKey: newNativeChatVisualChannel()
      })),
    [html, allowExternalOrigins]
  )
  const followUp = useContext(MobileNativeChatFollowUpSendContext)
  const latest = useRef({ followUp, onHeight })
  useEffect(() => {
    latest.current = { followUp, onHeight }
  }, [followUp, onHeight])

  // The visual posts past the shell's relay to this page; only its own window, on its channel, is heard.
  useEffect(() => {
    const governor = createNativeChatVisualHeightGovernor()
    let deferred: ReturnType<typeof setTimeout> | null = null
    let latestReported: number | null = null
    const act = createNativeChatVisualActionGate(channel, (url) => void openExternalLink(url))
    const applyHeight = (): void => {
      deferred = null
      if (latestReported === null) {
        return
      }
      const decision = governor.decide(latestReported, performance.now())
      if (decision.kind === 'apply') {
        latest.current.onHeight?.(decision.height)
      } else if (decision.kind === 'defer') {
        deferred = setTimeout(applyHeight, decision.retryInMs)
      }
    }
    const onMessage = (event: MessageEvent): void => {
      // Every visual's traffic reaches every frame's listener; read only this visual's channel.
      const data: unknown = event.data
      if (
        typeof data !== 'object' ||
        data === null ||
        !('channel' in data) ||
        data.channel !== channel
      ) {
        return
      }
      const frame = frameRef.current
      const relay = frame?.contentWindow
      // An opaque window throws on an index it lacks, so a relay that hasn't nested its visual yet is skipped.
      if (!frame || !relay || relay.length === 0 || event.source !== relay[0]) {
        return
      }
      const message = readNativeChatVisualFrameMessage(event.data, channel)
      if (!message || message.kind === 'reader-scroll') {
        return
      }
      if (message.kind === 'size') {
        // A full-screen frame fills the screen whatever its content measures.
        if (!latest.current.onHeight) {
          return
        }
        latestReported = message.height
        if (!deferred) {
          applyHeight()
        }
        return
      }
      // The key proves a trusted press inside the visual; a tap there also focuses its relay and activates this page.
      act(message, {
        gestured:
          message.gesture === gestureKey &&
          document.activeElement === frame &&
          navigator.userActivation?.isActive === true,
        send: latest.current.followUp?.send,
        // The relay hands the page's later messages to the visual, even after this frame is hidden.
        post: (reply) => relay.postMessage(reply, '*')
      })
    }
    window.addEventListener('message', onMessage)
    return () => {
      window.removeEventListener('message', onMessage)
      if (deferred) {
        clearTimeout(deferred)
      }
    }
  }, [channel, gestureKey])

  useEffect(() => {
    if (loadedRef.current) {
      frameRef.current?.contentWindow?.postMessage(
        nativeChatVisualThemeMessage(mobileNativeChatVisualTheme(colorScheme), channel),
        '*'
      )
    }
  }, [channel, colorScheme])

  return (
    <iframe
      key={channel}
      ref={frameRef}
      title={title}
      src={MOBILE_NATIVE_CHAT_VISUAL_FRAME_PATH}
      // Never allow-same-origin: the opaque origin keeps the visual away from the page's.
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      style={IFRAME_STYLE}
      onLoad={() => {
        loadedRef.current = true
        const document = buildNativeChatVisualDocument({
          html,
          channel,
          gestureKey,
          theme: mobileNativeChatVisualTheme(colorScheme),
          allowExternalOrigins
        })
        frameRef.current?.contentWindow?.postMessage(
          mobileNativeChatVisualDocumentMessage(document, title),
          '*'
        )
        onLoad()
      }}
    />
  )
}

// srcdoc inherits the shell CSP, so older shells keep visuals static and sandboxed with an opaque origin.
function SealedVisualFrame({ html, allowExternalOrigins, title }: VisualFrameProps) {
  const colorScheme = useMobileColorScheme()
  const document = useMemo(
    () =>
      buildNativeChatVisualDocument({
        html,
        channel: 'sealed',
        gestureKey: 'sealed',
        theme: mobileNativeChatVisualTheme(colorScheme),
        allowExternalOrigins
      }),
    // Sealed frames run no script, so a scheme rebuild loses no state.
    [html, colorScheme, allowExternalOrigins]
  )
  return (
    <iframe
      title={title}
      sandbox=""
      srcDoc={document}
      referrerPolicy="no-referrer"
      style={IFRAME_STYLE}
    />
  )
}

// Use DOM styles because this is an iframe, not a React Native view.
const IFRAME_STYLE = {
  border: 'none',
  width: '100%',
  height: '100%',
  backgroundColor: 'transparent'
} as const

const styles = StyleSheet.create({
  fullscreen: { flex: 1 }
})
