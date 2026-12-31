import { useState } from 'react'
import { translate } from '@/i18n/i18n'
import { useTranslate } from '@/i18n/use-translate'
import type { Repo } from '../../../../../shared/repository/repo-types'
import type { AgentSandboxNetwork } from '../../../../../shared/agent-launch/sandbox/agent-sandbox-policy'
import { SearchableSetting } from '../section-layout/SearchableSetting'
import { SettingsSegmentedControl, SettingsSwitchRow } from '../form-controls/SettingsFormControls'
import type { SettingsSearchEntry } from '../search/settings-search'

const copy = {
  title: () => translate('settings.repository.agentSandbox.title', 'Run agents in a sandbox'),
  description: () =>
    translate(
      'settings.repository.agentSandbox.description',
      'Agents Orca starts here can write only inside the workspace, temp and cache folders, and their own settings folders. Git hooks and config, also in nested repos, and project files other tools run (.mcp.json, .envrc, mise.toml, .vscode/tasks.json, Claude, Cursor and Gemini project settings) stay read-only; on Linux only those that already exist, and a symlink to one can still be replaced. Uses sandbox-exec on macOS and bubblewrap (bwrap) on Linux; agents do not start if it is missing.'
    ),
  network: () => translate('settings.repository.agentSandbox.network', 'Network'),
  allow: () => translate('settings.repository.agentSandbox.allow', 'Allow'),
  localOnly: () => translate('settings.repository.agentSandbox.localOnly', 'Local only'),
  localOnlyHint: () =>
    translate(
      'settings.repository.agentSandbox.localOnlyHint',
      'For local models; blocks cloud agents. On Linux this also blocks localhost.'
    ),
  windows: () =>
    translate(
      'settings.repository.agentSandbox.windows',
      'Not supported on Windows yet. Agents here run without the sandbox.'
    ),
  keyword: () => translate('settings.repository.agentSandbox.keyword', 'sandbox')
}

export function getRepositoryAgentSandboxSearchEntry(): SettingsSearchEntry {
  return { title: copy.title(), description: copy.description(), keywords: [copy.keyword()] }
}

export function RepositoryAgentSandboxSection({
  repo,
  updateRepo,
  isLocalWindowsProject,
  forceVisible = false
}: {
  repo: Repo
  updateRepo: (
    repoId: string,
    updates: { agentSandbox: Repo['agentSandbox'] | null }
  ) => void | Promise<boolean>
  isLocalWindowsProject: boolean
  forceVisible?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const [saveFailed, setSaveFailed] = useState(false)
  const entry = getRepositoryAgentSandboxSearchEntry()
  const policy = repo.agentSandbox
  const save = async (next: Repo['agentSandbox'] | null): Promise<void> => {
    setSaveFailed(false)
    const saved = await Promise.resolve(updateRepo(repo.id, { agentSandbox: next })).catch(
      () => false
    )
    setSaveFailed(saved === false)
  }
  return (
    <SearchableSetting
      title={entry.title}
      description={entry.description}
      keywords={[repo.displayName, ...(entry.keywords ?? [])]}
      className="space-y-2"
      forceVisible={forceVisible}
    >
      <SettingsSwitchRow
        label={entry.title}
        description={entry.description}
        checked={policy !== undefined}
        onChange={(checked) => void save(checked ? { network: 'allow' } : null)}
        note={
          isLocalWindowsProject ? (
            <p className="text-xs text-muted-foreground">{copy.windows()}</p>
          ) : null
        }
      />
      {policy ? (
        <div className="space-y-2 pb-3">
          <div className="text-xs font-medium">{copy.network()}</div>
          <SettingsSegmentedControl<AgentSandboxNetwork>
            value={policy.network}
            onChange={(network) => {
              if (network !== policy.network) {
                void save({ network })
              }
            }}
            ariaLabel={copy.network()}
            size="sm"
            options={[
              { value: 'allow', label: copy.allow() },
              { value: 'local-only', label: copy.localOnly() }
            ]}
          />
          {policy.network === 'local-only' ? (
            <p className="text-xs text-muted-foreground">{copy.localOnlyHint()}</p>
          ) : null}
        </div>
      ) : null}
      {saveFailed ? (
        <p role="alert" className="text-xs text-destructive">
          {t('sessionHistory.settings.saveError', 'Could not save. Try again.')}
        </p>
      ) : null}
    </SearchableSetting>
  )
}
