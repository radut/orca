import * as z from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

/** Host-owned (host-owned-settings.ts): the host that runs a chat's agent brings it back, so the switches live there. */
export const NATIVE_CHAT_AGENT_RECOVERY_HOST_SETTINGS = {
  shape: {
    nativeChatAutoContinueAfterUsageLimit: lazyZodSchema(() => z.boolean()),
    // The host's chat watchdog restarts its own panes' agents.
    nativeChatAgentAutoRestart: lazyZodSchema(() => z.boolean()),
    nativeChatAutoResurrect: lazyZodSchema(() => z.boolean())
  },
  // Absent means on.
  fallbacks: {
    nativeChatAutoContinueAfterUsageLimit: true,
    nativeChatAgentAutoRestart: true,
    nativeChatAutoResurrect: true
  }
}
