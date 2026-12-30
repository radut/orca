import type { HandlerGroup } from '../dispatch/handler-group-manifest'

export const TUI_HANDLER_GROUP: HandlerGroup = {
  name: 'tui',
  keys: ['tui'],
  load: async () => (await import('./tui-command.js')).TUI_HANDLERS
}
