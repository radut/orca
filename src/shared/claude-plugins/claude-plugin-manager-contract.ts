import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

/** Gates claudePlugins.* so an older host shows an update note instead of a method-not-found error. */
export const CLAUDE_PLUGIN_MANAGER_CAPABILITY = 'claude-plugins.manage.v1' as const

export const CLAUDE_PLUGIN_SCOPES = ['user', 'project', 'local'] as const
export type ClaudePluginScope = (typeof CLAUDE_PLUGIN_SCOPES)[number]

export type ClaudeInstalledPlugin = {
  id: string
  name: string
  marketplace: string
  version: string | null
  /** Null for a scope Claude manages itself (managed, session). Only user scope is changed here. */
  scope: ClaudePluginScope | null
  enabled: boolean
  description: string | null
  /** Claude's own built-in feature, which can only be turned on or off. */
  builtin: boolean
}

export type ClaudeMarketplace = { name: string; source: string }

export type ClaudeAvailablePlugin = {
  id: string
  name: string
  marketplace: string
  version: string | null
  description: string | null
}

export type ClaudePluginInventory = {
  installed: ClaudeInstalledPlugin[]
  marketplaces: ClaudeMarketplace[]
}

/** A CLI run that failed resolves with its own message, so the UI can show it as the CLI said it. */
export type ClaudePluginActionResult =
  | { ok: true; message: string }
  | { ok: false; message: string }

export const ClaudePluginsRunParams = lazyZodSchema(() => {
  // A leading dash would reach the CLI as an option.
  const argument = (max: number) =>
    z.string().trim().min(1).max(max).regex(/^[^-]/, 'Must not start with "-".')
  const pluginId = argument(512)
  // The CLI runs from the home folder, where project and local scopes don't apply.
  const scope = z.literal('user')
  return z.discriminatedUnion('action', [
    z.strictObject({
      action: z.enum(['enable', 'disable', 'update', 'uninstall']),
      pluginId,
      scope
    }),
    z.strictObject({ action: z.literal('install'), pluginId }),
    z.strictObject({ action: z.literal('marketplace-add'), source: argument(2048) }),
    z.strictObject({
      action: z.enum(['marketplace-remove', 'marketplace-update']),
      name: argument(256)
    })
  ])
})
export type ClaudePluginAction = z.infer<typeof ClaudePluginsRunParams>
