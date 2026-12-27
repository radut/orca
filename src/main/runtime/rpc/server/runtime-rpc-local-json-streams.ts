// Local NDJSON subscriptions admitted on the primary runtime socket (`orca chat attach`, `orca terminal attach`, `orca tui`).
export const LOCAL_JSON_STREAM_METHODS = new Set([
  'agentSession.subscribe',
  'agentSession.subscribeStatus',
  'runtime.clientEvents.subscribe',
  'terminal.subscribe'
])
