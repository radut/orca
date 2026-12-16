import type {
  BotsListEndLine,
  OfflineBotHost
} from '../worktree/workspace-list/workspace-list-types'
import type { Translate } from '../i18n/mobile-i18n'
import { hostBotUnreachableLine, type HostBotListing } from './host-bot-listing'

/** One server that can't be reached says so by name (with its own reason line when given); several say how many, and name them on tap. */
export function cantReachLine(
  hosts: readonly (OfflineBotHost & { line?: string })[],
  t: Translate
): BotsListEndLine | null {
  const [only] = hosts
  if (!only) {
    return null
  }
  return hosts.length === 1
    ? {
        key: `unlisted:${only.hostId}`,
        text:
          only.line ??
          t('bots.list.cantReach', 'Can’t reach {{host}}. Its bots show when it’s back.', {
            host: only.label
          }),
        offlineHosts: hosts
      }
    : {
        key: 'unlisted:offline-hosts',
        text: t('bots.list.hostsOffline', '{{count}} hosts offline', { count: hosts.length }),
        offlineHosts: hosts
      }
}

/** Gathers down servers into one end line; one still being waited for keeps its own line instead. */
export function offlineBotHosts(t: Translate) {
  const hosts: (OfflineBotHost & { line: string })[] = []
  return {
    /** False when the server is only being waited for; a server known to hold no bots says nothing. */
    add: (listing: Extract<HostBotListing, { kind: 'unreachable' }>): boolean => {
      if (listing.reason === 'waiting') {
        return false
      }
      if (!listing.noBots) {
        const line = hostBotUnreachableLine(listing.reason, listing.hostLabel, t)
        hosts.push({ hostId: listing.hostId, label: listing.hostLabel, line })
      }
      return true
    },
    lines: (): BotsListEndLine[] => {
      const line = cantReachLine(hosts, t)
      return line ? [line] : []
    }
  }
}
