import { applyHookSettingsChange } from './repo-hook-settings-defaults'
import { resolveHookCommandSourcePolicy } from './hooks/hook-command-source-policy'
import type { SetupScriptImportCandidate } from './setup-script-imports'
import type { OrcaHooks, RepoHookSettings } from './orca-yaml-hook-types'
import type { Repo } from '../repository/repo-types'

export function hasEffectiveSetupCommand(
  repo: Repo,
  hooksResult: { hooks: Pick<OrcaHooks, 'scripts'> | null }
): boolean {
  const localSetup = repo.hookSettings?.scripts?.setup?.trim()
  const sharedSetup = hooksResult.hooks?.scripts?.setup?.trim()
  const rawPolicy = repo.hookSettings?.commandSourcePolicy
  const sourcePolicy = resolveHookCommandSourcePolicy(rawPolicy, {
    hasLocalScript: Boolean(localSetup)
  })

  if (sourcePolicy === 'local-only') {
    return Boolean(localSetup)
  }

  if (sourcePolicy === 'run-both') {
    return Boolean(sharedSetup || localSetup)
  }

  return Boolean(sharedSetup)
}

/** The hook settings an imported setup script leaves, as the setup prompt's import saves them. */
export function buildImportedHookSettings(
  repo: Repo,
  candidate: SetupScriptImportCandidate,
  hasSharedHooks: boolean
): RepoHookSettings {
  const { setup, archive, devcontainerCommands } = candidate
  return applyHookSettingsChange(repo.hookSettings, {
    importedSetup: { setup, archive, devcontainerCommands, hasSharedHooks }
  })
}
