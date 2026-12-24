import type { NetworkProxySettings } from '../../../shared/network/network-proxy'
import type { runClaudeCommandProcess } from './claude-command-process'

/** The login command with the app's current HTTP proxy, read at each run. */
export function proxiedClaudeLoginCommand(
  run: typeof runClaudeCommandProcess,
  readSettings: () => NetworkProxySettings
): typeof runClaudeCommandProcess {
  return (args, config, timeoutMs, options) => {
    const { httpProxyUrl, httpProxyBypassRules } = readSettings()
    return run(args, config, timeoutMs, {
      ...options,
      networkProxySettings: { httpProxyUrl, httpProxyBypassRules }
    })
  }
}
