import { useMemo, useState } from 'react'
import { getRepoExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import { getRepoIdFromWorktreeId } from '../../../../../../shared/worktree/id'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { useTranslate } from '@/i18n/use-translate'
import {
  getRuntimeTargetHostId,
  runtimeTargetEnvironmentId,
  runtimeTargetForOwnerEnvironment
} from '@/runtime/rpc/targets/runtime-client-target'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../ui/select'
import { SettingsGroup } from '../../section-layout/SettingsGroup'
import type { SettingsHostScope } from '../../../../runtime/hosts/selection/settings-host-scope'
import { useRepoWorktreeFileContext } from '../../repository/use-repo-worktree-file-context'
import { ClaudeSettingsEditor } from './ClaudeSettingsEditor'
import type { ClaudeProjectFiles } from './claude-settings-scope-files'
import { useClaudeSettingsScopes } from './use-claude-settings-scopes'
import { CLAUDE_SETTINGS_SECTION_ID } from './claude-settings-section-id'
import { useAppStoreKey } from '@/store/use-app-store-keys'

export function ClaudeSettingsSection({
  hostScope
}: {
  hostScope: SettingsHostScope
}): React.JSX.Element | null {
  const t = useTranslate()
  const environmentId = runtimeTargetEnvironmentId(hostScope.target)
  // A stable target, so the files are not reread on every render.
  const target = useMemo(() => runtimeTargetForOwnerEnvironment(environmentId), [environmentId])
  const repos = useAppStoreKey('repos')
  const activeWorktreeId = useAppStoreKey('activeWorktreeId')
  const hostRepos = useMemo(() => {
    const hostId = getRuntimeTargetHostId(target)
    return repos.filter((repo) => getRepoExecutionHostId(repo) === hostId)
  }, [repos, target])
  const [chosenRepoId, setChosenRepoId] = useState<string | null>(null)
  const preferredRepoId =
    chosenRepoId ?? (activeWorktreeId ? getRepoIdFromWorktreeId(activeWorktreeId) : null)
  const repo = hostRepos.find((entry) => entry.id === preferredRepoId) ?? hostRepos[0] ?? null
  if (!hostScope.available) {
    return null
  }
  const picker = (
    <ProjectPicker repos={hostRepos} value={repo?.id ?? null} onChange={setChosenRepoId} />
  )
  return (
    <SettingsGroup
      id={CLAUDE_SETTINGS_SECTION_ID}
      title={t('settings.claudeSettings.title', 'Claude Code settings files')}
      description={t(
        'settings.claudeSettings.description',
        "Permission rules and hooks from Claude's settings.json on this host. Not available in the phone app."
      )}
    >
      {repo ? (
        <RepoClaudeSettings key={repo.id} repo={repo} target={target} picker={picker} />
      ) : (
        <ClaudeSettingsLoader target={target} project={null} picker={picker} />
      )}
    </SettingsGroup>
  )
}

function RepoClaudeSettings({
  repo,
  target,
  picker
}: {
  repo: Repo
  target: RuntimeClientTarget
  picker: React.ReactNode
}): React.JSX.Element {
  const { fileContext, targetRootPath, runtimeEnvironmentId } = useRepoWorktreeFileContext(repo)
  const project = useMemo(
    (): ClaudeProjectFiles => ({ fileContext, rootPath: targetRootPath, runtimeEnvironmentId }),
    [fileContext, runtimeEnvironmentId, targetRootPath]
  )
  return <ClaudeSettingsLoader target={target} project={project} picker={picker} />
}

function ClaudeSettingsLoader({
  target,
  project,
  picker
}: {
  target: RuntimeClientTarget
  project: ClaudeProjectFiles | null
  picker: React.ReactNode
}): React.JSX.Element {
  const { scopes, edit } = useClaudeSettingsScopes(target, project)
  return <ClaudeSettingsEditor scopes={scopes} onEdit={edit} projectPicker={picker} />
}

function ProjectPicker({
  repos,
  value,
  onChange
}: {
  repos: readonly Repo[]
  value: string | null
  onChange: (repoId: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  const label = t('settings.claudeSettings.project', 'Project')
  return (
    <div className="flex items-center gap-2 pb-1 text-xs">
      <span className="w-14 shrink-0 font-medium">{label}</span>
      {repos.length === 0 ? (
        <span className="text-muted-foreground">
          {t('settings.claudeSettings.noProjects', 'No projects on this host.')}
        </span>
      ) : (
        <Select value={value ?? undefined} onValueChange={onChange}>
          <SelectTrigger size="sm" className="w-64" aria-label={label}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {repos.map((repo) => (
              <SelectItem key={repo.id} value={repo.id}>
                {repo.displayName || repo.path}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  )
}
