import type { HandlerGroup } from '../dispatch/handler-group-manifest'

export const TERMINAL_HANDLER_GROUPS: readonly HandlerGroup[] = [
  {
    name: 'terminal',
    keys: [
      'terminal list',
      'terminal show',
      'terminal read',
      'terminal send',
      'terminal wait',
      'terminal rename',
      'terminal set-pane-title',
      'terminal create',
      'terminal switch',
      'terminal close',
      'terminal split'
    ],
    load: async () => (await import('./terminal.js')).TERMINAL_HANDLERS
  },
  {
    name: 'terminal-attach',
    keys: ['terminal attach'],
    load: async () => (await import('./attach/terminal-attach-command.js')).TERMINAL_ATTACH_HANDLERS
  }
]
