import type { RpcClient } from '../../../../transport/rpc/rpc-client-contract'
import {
  openMobileNativeChatSendBudget,
  typeMobileNativeChatCommandWithOutcome,
  type MobileNativeChatSendOutcome
} from '../../composer/delivery/mobile-native-chat-send'
import { healMobileNativeChatStaleInput } from '../../composer/delivery/mobile-native-chat-stale-input'

/** Codex takes an option command typed into a clean composer, so stale input heals first. */
export async function typeMobileNativeChatCodexCommand(
  client: RpcClient,
  terminal: string,
  deviceToken: string | null,
  command: string,
  whole: boolean
): Promise<MobileNativeChatSendOutcome> {
  const deadline = openMobileNativeChatSendBudget()
  const mobileClient = deviceToken ? { id: deviceToken, type: 'mobile' as const } : undefined
  if (!(await healMobileNativeChatStaleInput({ client, terminal, deviceToken, deadline }))) {
    return 'rejected'
  }
  return typeMobileNativeChatCommandWithOutcome({
    client,
    terminal,
    command,
    ...(mobileClient ? { mobileClient } : {}),
    whole,
    deadline
  })
}
