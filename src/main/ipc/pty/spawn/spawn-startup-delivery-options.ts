import type { PtySpawnOptions } from '../../../providers/pty/provider-contract'
import { getStartupTerminalIngressIntent } from '../../../pty/host-env/terminal-startup-color-query-replies'

/** How a spawn delivers its startup command and seeds its startup terminal replies. */
export function spawnStartupDeliveryOptions(
  args: Parameters<typeof getStartupTerminalIngressIntent>[0] & {
    startupCommandDelivery?: PtySpawnOptions['startupCommandDelivery']
  }
): Pick<PtySpawnOptions, 'startupCommandDelivery' | 'startupIngress'> {
  const startupIngress = getStartupTerminalIngressIntent(args)
  return {
    ...(args.startupCommandDelivery !== undefined
      ? { startupCommandDelivery: args.startupCommandDelivery }
      : {}),
    ...(startupIngress ? { startupIngress } : {})
  }
}
