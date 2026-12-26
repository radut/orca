// The function-key bar, Midnight Commander style: a slot per F-key, blank when it does nothing here.
import type { TuiNode, TuiTree } from '../model/tui-tree'
import type { TuiState } from '../model/tui-state'
import { canCreateWorkspace, canStop } from '../actions/tui-actions'

export type KeySlot = { key: string; label: string }

export function keyBarSlots(state: TuiState, tree: TuiTree, node: TuiNode | null): KeySlot[] {
  const dialog = state.dialog
  if (dialog) {
    if (dialog.kind === 'confirm') {
      return [
        { key: 'y', label: 'Yes' },
        { key: 'n', label: 'No' }
      ]
    }
    if (dialog.kind === 'help') {
      return [{ key: 'Esc', label: 'Close' }]
    }
    return [
      { key: 'Enter', label: dialog.kind === 'input' ? 'OK' : 'Go' },
      { key: 'Esc', label: 'Cancel' }
    ]
  }
  const inWorkspace = node !== null && node.kind !== 'project'
  const slot = (key: string, label: string, enabled: boolean): KeySlot => ({
    key,
    label: enabled ? label : ''
  })
  return [
    slot('1', 'Help', true),
    slot('2', 'Host', true),
    slot('3', state.zoomed ? 'Split' : 'Zoom', true),
    slot('4', 'Send', node?.kind === 'chat'),
    slot('5', 'Term', inWorkspace),
    slot('6', 'Agent', inWorkspace),
    slot('7', 'NewWs', canCreateWorkspace(tree, node)),
    slot('8', 'Stop', canStop(node)),
    slot('9', 'Filter', true),
    slot('10', 'Quit', true)
  ]
}

export const HELP_LINES: readonly string[] = [
  'Orca TUI: your projects, workspaces, terminals and chats.',
  '',
  'Moving around',
  '  Up/Down, j/k        Move the cursor',
  '  PgUp/PgDn           Move a page',
  '  Home/End, g/G       First / last row',
  '  Right/l, Left/h     Open / close a row, or go to its parent',
  '  Space               Open or close a row',
  '  Tab                 Switch between the tree and the preview',
  '  / or Ctrl-P         Jump to a workspace, branch, terminal or chat',
  '  n                   Next item waiting for you',
  '  F9, f               Filter by status: all, waiting, working, done, idle',
  '  F3, z               One panel full width, or both',
  '  F2, S               Switch host: this computer or a paired one',
  '  r                   Reload everything now',
  '',
  'Acting',
  '  Enter               Open the terminal or chat; detach to come back',
  '  F5, t               New terminal in the selected workspace',
  '  F6, a               Start an agent in the selected workspace',
  '  F7, c               Create a workspace in the selected project',
  '  F4, m               Send a message to the selected chat',
  '  F8, x               Stop the running turn (asks first)',
  '  F10, q, Ctrl-C      Quit;  Ctrl-Z suspends (not on Windows)',
  '',
  'Status marks',
  '  waiting for you     An agent asks something. Answer it in Orca or on your phone,',
  '                      or open it with Enter; this view does not answer approvals.',
  '  working / done / idle',
  '',
  'Nothing here deletes anything or changes settings.'
]
