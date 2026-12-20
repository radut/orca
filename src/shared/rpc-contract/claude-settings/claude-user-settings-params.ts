import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import {
  CLAUDE_PERMISSION_LISTS,
  type CLAUDE_SETTINGS_FILE_CHANGED,
  type ClaudeSettingsEditError,
  type ClaudeSettingsView
} from '../../claude-settings/claude-settings-document'

export const ClaudeUserSettingsEditParams = lazyZodSchema(() => {
  const Text = z.string().max(16_384)
  const List = z.enum(CLAUDE_PERMISSION_LISTS)
  const Hook = z.object({ event: z.string().max(64), matcher: Text, command: Text }).strict()
  return z
    .object({
      /** Disk signature the client edited; null when it saw no file. */
      revision: z.string().max(128).nullable(),
      edit: z.discriminatedUnion('kind', [
        z.object({ kind: z.literal('permission-add'), list: List, rule: Text }).strict(),
        z
          .object({ kind: z.literal('permission-replace'), list: List, from: Text, to: Text })
          .strict(),
        z.object({ kind: z.literal('permission-remove'), list: List, rule: Text }).strict(),
        z.object({ kind: z.literal('hook-add'), hook: Hook }).strict(),
        z.object({ kind: z.literal('hook-replace'), from: Hook, to: Hook }).strict(),
        z.object({ kind: z.literal('hook-remove'), hook: Hook }).strict()
      ])
    })
    .strict()
})

export type ClaudeUserSettingsRead = { path: string; view: ClaudeSettingsView }

/** `changed`: the file moved on since `revision`; nothing was written. */
export type ClaudeUserSettingsEditReply =
  | ({ ok: true } & ClaudeUserSettingsRead)
  | { ok: false; error: ClaudeSettingsEditError | typeof CLAUDE_SETTINGS_FILE_CHANGED }
