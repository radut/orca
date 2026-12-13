export type VoiceUiApi = {
  /** Voice navigate_ui's close-settings verb — the settings back button, over IPC. */
  onCloseSettings: (callback: () => void) => () => void
  /** Voice navigate_ui's new-browser-tab verb — the lane #31859 deleted with its last listener. Optional: the web client has no menu-driven new-tab intent. */
  onNewBrowserTab?: (callback: () => void) => () => void
  onDictationKeyDown: (callback: () => void) => () => void
  onVoiceControlToggle: (callback: () => void) => () => void
}
