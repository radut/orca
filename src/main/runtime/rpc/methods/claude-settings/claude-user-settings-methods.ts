import { defineMethod } from '../../core'
import { ClaudeUserSettingsEditParams } from '../../../../../shared/rpc-contract/claude-settings/claude-user-settings-params'
import {
  editClaudeUserSettings,
  readClaudeUserSettings
} from '../../../../claude-settings/claude-user-settings-file'

// Hooks run commands as this host's user, so phones may neither read nor change them.
function refuseMobile(clientKind: 'mobile' | 'runtime' | undefined): void {
  if (clientKind === 'mobile') {
    throw new Error('Claude settings are not available on the phone.')
  }
}

export const CLAUDE_USER_SETTINGS_METHODS = [
  defineMethod({
    name: 'claudeSettings.readUser',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: null,
    handler: async (_params, { clientKind }) => {
      refuseMobile(clientKind)
      return readClaudeUserSettings()
    }
  }),
  defineMethod({
    name: 'claudeSettings.editUser',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: ClaudeUserSettingsEditParams,
    handler: async (params, { clientKind }) => {
      refuseMobile(clientKind)
      return editClaudeUserSettings(params.revision, params.edit)
    }
  })
]
