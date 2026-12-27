import { getDefaultRepoHookSettings } from './repo-hook-settings-defaults'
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

export function buildImportedHookSettings(
  repo: Repo,
  candidate: SetupScriptImportCandidate,
  hasSharedHooks: boolean
): RepoHookSettings {
  const defaults = getDefaultRepoHookSettings()
  const current = repo.hookSettings
  return {
    ...defaults,
    ...current,
    setupRunPolicy: current?.setupRunPolicy ?? defaults.setupRunPolicy,
    // Why: leave local-only implicit so clearing the imported script falls back to orca.yaml.
    commandSourcePolicy:
      current?.commandSourcePolicy === 'local-only'
        ? 'local-only'
        : hasSharedHooks
          ? 'run-both'
          : undefined,
    scripts: {
      ...defaults.scripts,
      ...current?.scripts,
      setup: candidate.setup,
      devcontainerCommands: candidate.devcontainerCommands,
      archive: candidate.archive ?? current?.scripts?.archive ?? defaults.scripts.archive
    }
  }
}
