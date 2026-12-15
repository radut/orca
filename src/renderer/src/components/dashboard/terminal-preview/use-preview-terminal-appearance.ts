import { useMemo } from 'react'
import { useShallow } from '@/store/shallow'
import type { ITheme } from '@xterm/xterm'
import { composeActiveTerminalTheme } from '@/components/terminal-pane/appearance/terminal-appearance'
import { useSystemPrefersDark } from '@/hooks/theme/use-system-prefers-dark'
import { useForcedColorsPalette } from '@/hooks/theme/use-forced-colors-palette'
import {
  resolveEffectiveTerminalAppearance,
  terminalSettingsUnderForcedColors
} from '@/lib/terminal/appearance/terminal-theme'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'

/** The preview's terminal theme, mode and forced-colors flag, following system dark mode and OS contrast. */
export function usePreviewTerminalAppearance(settings: GlobalSettings | null): {
  terminalTheme: ITheme | null
  terminalMode: ReturnType<typeof resolveEffectiveTerminalAppearance>['mode']
  terminalForcedColors: boolean
} {
  const systemPrefersDark = useSystemPrefersDark()
  const forcedColors = useForcedColorsPalette()
  const {
    terminalTheme: composedTheme,
    terminalMode,
    terminalForcedColors
  } = useMemo(() => {
    if (!settings) {
      return { terminalTheme: null, terminalMode: 'dark' as const, terminalForcedColors: false }
    }
    const appearance = resolveEffectiveTerminalAppearance(settings, systemPrefersDark, forcedColors)
    const theme = composeActiveTerminalTheme(
      appearance.theme,
      terminalSettingsUnderForcedColors(settings, appearance)
    )
    return {
      terminalTheme: theme,
      terminalMode: appearance.mode,
      terminalForcedColors: appearance.forcedColors
    }
  }, [settings, systemPrefersDark, forcedColors])
  // Settings arrive as cloned snapshots; compare theme values before reapplying.
  const retainTheme = useShallow((theme: ITheme | null) => theme)
  return { terminalTheme: retainTheme(composedTheme), terminalMode, terminalForcedColors }
}
