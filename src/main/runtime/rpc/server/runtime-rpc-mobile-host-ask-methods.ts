/** Prompts that wait on the host that raised them, answered from the phone; spread into the execution-host routes. */
export const MOBILE_HOST_ASK_RPC_METHODS = [
  // A paired server's prompt waits on this computer for its person, as on its phone. Released phones'
  // per-agent server lists get method_not_found and hide; each server's switch is in Settings › Bots.
  'pairedServerAsks.list',
  'pairedServerAsks.decide',
  'pairedServerAsks.servers',
  // A secret request waits on the host whose agent asked; the phone answers it there.
  'secretRequests.subscribe',
  'secretRequests.respond'
] as const
