/** Shared Electron-free sandbox document. Parse CSP before visual markup so later HTML cannot loosen it. */

import { PANEL_DESIGN_TOKEN_ALLOWLIST } from '../../plugins/frames/plugin-panel-design-tokens'
import { NATIVE_CHAT_VISUAL_CSP, nativeChatVisualIsolatedCsp } from './native-chat-visual-csp'
import { NATIVE_CHAT_VISUAL_STORAGE_SCRIPT } from './native-chat-visual-storage'
import { nativeChatVisualThemeCss, type NativeChatVisualTheme } from './native-chat-visual-theme'
import {
  NATIVE_CHAT_VISUAL_SIZE_TYPE,
  NATIVE_CHAT_VISUAL_OPEN_LINK_TYPE,
  NATIVE_CHAT_VISUAL_THEME_TYPE,
  NATIVE_CHAT_VISUAL_PING_TYPE,
  NATIVE_CHAT_VISUAL_PONG_TYPE,
  NATIVE_CHAT_VISUAL_READER_SCROLL_TYPE,
  NATIVE_CHAT_VISUAL_MAX_HEIGHT,
  nativeChatVisualFrameScript
} from './native-chat-visual-frame-script'
import {
  readNativeChatVisualGesture,
  readNativeChatVisualPromptRequest,
  type NativeChatVisualPromptRequest
} from './native-chat-visual-prompt'
export type { NativeChatVisualTheme } from './native-chat-visual-theme'
export {
  NATIVE_CHAT_VISUAL_SIZE_TYPE,
  NATIVE_CHAT_VISUAL_OPEN_LINK_TYPE,
  NATIVE_CHAT_VISUAL_THEME_TYPE,
  NATIVE_CHAT_VISUAL_PING_TYPE,
  NATIVE_CHAT_VISUAL_PONG_TYPE,
  NATIVE_CHAT_VISUAL_READER_SCROLL_TYPE,
  NATIVE_CHAT_VISUAL_MAX_HEIGHT
} from './native-chat-visual-frame-script'

export {
  NATIVE_CHAT_VISUAL_CDN_ORIGINS,
  NATIVE_CHAT_VISUAL_CSP,
  nativeChatVisualIsolatedCsp
} from './native-chat-visual-csp'

// Set about:srcdoc base before CSP to keep #links inside the frame; subsequent base-uri none rejects visual-supplied overrides.
const INERT_BASE = '<base href="about:srcdoc">'

/** Frame names carry this prefix so the main process registers them before content runs. */
export const NATIVE_CHAT_VISUAL_FRAME_NAME_PREFIX = 'orca-chat-visual:'

/** Visuals' own wait for an answer: at 1 s, a busy visual in WebKit answered too late. */
export const NATIVE_CHAT_VISUAL_PONG_TIMEOUT_MS = 5_000

const NATIVE_CHAT_VISUAL_MIN_HEIGHT = 80
const MAX_LINK_LENGTH = 2048

/** Theme variables a visual may style against: the plugin panel set plus the chart series. */
export const NATIVE_CHAT_VISUAL_THEME_TOKENS = [
  ...PANEL_DESIGN_TOKEN_ALLOWLIST,
  '--chart-1',
  '--chart-2',
  '--chart-3',
  '--chart-4',
  '--chart-5'
] as const

export const NATIVE_CHAT_VISUAL_GUEST_THEME_PUBLISH = 'nativeChat:publishVisualGuestTheme'
export const NATIVE_CHAT_VISUAL_GUEST_THEME_READ = 'nativeChat:readVisualGuestTheme'
export const NATIVE_CHAT_VISUAL_GUEST_THEME_UPDATE = 'nativeChat:visualGuestThemeChanged'

export type NativeChatVisualGuestTheme = { css: string; colorScheme: 'light' | 'dark' }

// Bare controls look like Orca's at zero specificity, so any rule the visual writes wins.
const CONTROLS_CSS = [
  ':where(button,input,select,textarea){font:inherit;font-size:13px;color:inherit}',
  ':where(button:not([hidden])){display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:32px;padding:0 12px;border:1px solid var(--border);border-radius:calc(var(--radius) * .8);background:var(--background);font-weight:500;cursor:pointer}',
  ':where(button:hover:not(:disabled)){background:var(--accent);color:var(--accent-foreground)}',
  ':where(input:not([type=range],[type=checkbox],[type=radio],[type=color],[type=file]),select,textarea){box-sizing:border-box;min-height:32px;padding:4px 10px;border:1px solid var(--input);border-radius:calc(var(--radius) * .8);background:transparent}',
  ':where(button:disabled,input:disabled,select:disabled,textarea:disabled){opacity:.5;cursor:default}',
  ':where(input[type=range],input[type=checkbox],input[type=radio]){accent-color:var(--primary)}',
  ':where(:focus-visible){outline:2px solid var(--ring);outline-offset:2px}',
  '@media (prefers-reduced-motion:reduce){*,::before,::after{animation-duration:1ms!important;animation-iteration-count:1!important;transition-duration:1ms!important;scroll-behavior:auto!important}}'
].join('')

// Grow frames to fit, hide their scrollbar unless capped, and inherit the thread background; later visual CSS may override defaults.
// Fitted frames get their gutter from the host: padding in here would make 100vh content grow its own frame.
function visualBaseCss(fitFrame: boolean): string {
  const scrollbars = fitFrame
    ? '}html:not(.orca-visual-capped){scrollbar-width:none}html:not(.orca-visual-capped)::-webkit-scrollbar{display:none}'
    : '}'
  const gutter = fitFrame ? '' : ';padding:16px;box-sizing:border-box'
  return `html{background:var(--background);color:var(--foreground);font-family:var(--font-sans);font-size:14px;line-height:1.5${scrollbars}body{margin:0${gutter}}code,pre,kbd,samp{font-family:var(--font-mono)}${CONTROLS_CSS}`
}

export const nativeChatVisualGuestTheme = (
  theme: NativeChatVisualTheme
): NativeChatVisualGuestTheme => ({
  css: nativeChatVisualThemeCss(theme) + visualBaseCss(false),
  colorScheme: theme.colorScheme
})

/** A fresh channel for one visual document. */
export function newNativeChatVisualChannel(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** Build per-document srcdoc; unique channel tags every shell message so the host can reject other documents’ traffic. */
export function buildNativeChatVisualDocument(args: {
  html: string
  channel: string
  /** A fresh secret the host checks on links and prompts; see the frame script. */
  gestureKey: string
  theme: NativeChatVisualTheme
  /** Only true when no local host images were resolved for this page; defaults false (fail-closed). */
  allowExternalOrigins?: boolean
}): string {
  const scheme = args.theme.colorScheme === 'dark' ? 'dark' : 'light'
  const allowExternal = args.allowExternalOrigins === true
  const scriptNonce = allowExternal ? null : newNativeChatVisualChannel()
  const csp = allowExternal
    ? NATIVE_CHAT_VISUAL_CSP
    : nativeChatVisualIsolatedCsp(scriptNonce ?? undefined)
  const scriptOpen = scriptNonce ? `<script nonce="${scriptNonce}">` : '<script>'
  return `<!doctype html>
<html class="${scheme}">
<head>
<meta charset="utf-8">
${INERT_BASE}
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style id="orca-visual-theme">${nativeChatVisualThemeCss(args.theme)}</style>
<style>${visualBaseCss(true)}</style>
${scriptOpen}${NATIVE_CHAT_VISUAL_STORAGE_SCRIPT}${nativeChatVisualFrameScript(args.channel, args.gestureKey)}</script>
</head>
${args.html}`
}

type NativeChatVisualFrameMessage =
  | { kind: 'size'; height: number }
  | NativeChatVisualPromptRequest
  | { kind: 'open-link'; url: string; gesture: string | null }
  /** Forwarded input; the host checks whether the transcript actually moved. */
  | { kind: 'reader-scroll'; input: 'wheel'; deltaY: number }
  | { kind: 'reader-scroll'; input: 'touch' }
  | { kind: 'reader-scroll'; input: 'press' }

/** A message from a visual's shell, validated; null for anything else. */
export function readNativeChatVisualFrameMessage(
  data: unknown,
  channel: string
): NativeChatVisualFrameMessage | null {
  if (typeof data !== 'object' || data === null) {
    return null
  }
  if (!('channel' in data) || data.channel !== channel) {
    return null
  }
  if (!('type' in data)) {
    return readNativeChatVisualPromptRequest(data)
  }
  if (data.type === NATIVE_CHAT_VISUAL_SIZE_TYPE) {
    const height = 'height' in data ? data.height : undefined
    return typeof height === 'number' && Number.isFinite(height) && height > 0
      ? { kind: 'size', height }
      : null
  }
  if (data.type === NATIVE_CHAT_VISUAL_READER_SCROLL_TYPE) {
    const input = 'input' in data ? data.input : undefined
    if (input === 'touch' || input === 'press') {
      return { kind: 'reader-scroll', input }
    }
    const deltaY = 'deltaY' in data ? data.deltaY : undefined
    return input === 'wheel' &&
      typeof deltaY === 'number' &&
      Number.isFinite(deltaY) &&
      deltaY !== 0
      ? { kind: 'reader-scroll', input, deltaY }
      : null
  }
  if (data.type === NATIVE_CHAT_VISUAL_OPEN_LINK_TYPE) {
    const url = 'url' in data ? data.url : undefined
    if (typeof url !== 'string' || url.length > MAX_LINK_LENGTH) {
      return null
    }
    try {
      const parsed = new URL(url)
      return parsed.protocol === 'http:' || parsed.protocol === 'https:'
        ? { kind: 'open-link', url: parsed.href, gesture: readNativeChatVisualGesture(data) }
        : null
    } catch {
      return null
    }
  }
  return null
}

/** The ping id a visual's shell answered on `channel`, or null for anything else. */
export function readNativeChatVisualPong(data: unknown, channel: string): number | null {
  if (typeof data !== 'object' || data === null || !('channel' in data) || !('type' in data)) {
    return null
  }
  if (data.channel !== channel || data.type !== NATIVE_CHAT_VISUAL_PONG_TYPE) {
    return null
  }
  const id = 'id' in data ? data.id : undefined
  return typeof id === 'number' && Number.isSafeInteger(id) ? id : null
}

export function clampNativeChatVisualHeight(height: number): number {
  return Math.min(
    NATIVE_CHAT_VISUAL_MAX_HEIGHT,
    Math.max(NATIVE_CHAT_VISUAL_MIN_HEIGHT, Math.round(height))
  )
}

export function nativeChatVisualPingMessage(
  id: number,
  channel: string
): { type: string; channel: string; id: number } {
  return { type: NATIVE_CHAT_VISUAL_PING_TYPE, channel, id }
}

export function nativeChatVisualThemeMessage(
  theme: NativeChatVisualTheme,
  channel: string
): { type: string; channel: string; css: string; colorScheme: 'light' | 'dark' } {
  return {
    type: NATIVE_CHAT_VISUAL_THEME_TYPE,
    channel,
    css: nativeChatVisualThemeCss(theme),
    colorScheme: theme.colorScheme
  }
}
