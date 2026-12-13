import type { MainKeyInput } from '../../../shared/keybindings/main-key-input'

export type MainKeyInputUiApi = {
  onMainKeyInput: (callback: (input: MainKeyInput) => void) => () => void
}
