import type { SleepingMailUiApi } from './ui-sleeping-mail-api'
import type { PaneAgentRestartUiApi } from './ui-pane-agent-restart-api'
import type { TabViewModeUiApi } from './ui-tab-view-mode-api'

/** UI command events declared in their own modules and joined to the main list. */
export type UiCommandEventExtensions = SleepingMailUiApi & PaneAgentRestartUiApi & TabViewModeUiApi
