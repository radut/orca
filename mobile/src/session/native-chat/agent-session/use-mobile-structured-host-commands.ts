import { useMobileStructuredSkillReload } from '../skills/use-mobile-structured-skill-reload'
import { useMobileStructuredAccountUsage } from '../usage/use-mobile-structured-account-usage'
import type { MobileStructuredAgentSessionArgs } from './mobile-structured-agent-session-contract'

/** The host-answered Orca commands a phone runs itself: `/usage` and `/reload`. */
export function useMobileStructuredHostCommands(
  args: MobileStructuredAgentSessionArgs,
  accountUsageReported: boolean
) {
  return {
    accountUsage: useMobileStructuredAccountUsage(args, accountUsageReported),
    skillReload: useMobileStructuredSkillReload(args)
  }
}
