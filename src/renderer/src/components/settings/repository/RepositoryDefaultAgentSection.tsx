import { useState } from 'react'
import { translate } from '@/i18n/i18n'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import type { Repo } from '../../../../../shared/repository/repo-types'
import { getRepoExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import { normalizeProjectDefaultTuiAgent } from '../../../../../shared/agent-launch/choices/default-agent-settings'
import { getAgentCatalog } from '@/lib/agent-catalog/agent-catalog'
import { agentDetectionTargetForHost } from '@/lib/agent-session/launch/inventory/useAgentDetectionTarget'
import { useDetectedAgents } from '@/lib/agent-session/launch/inventory/useDetectedAgents'
import { DefaultAgentSetting } from '../agents/launch/DefaultAgentSetting'
import { SearchableSetting } from '../section-layout/SearchableSetting'
import type { SettingsSearchEntry } from '../search/settings-search'
import { searchKeywords } from '../search/settings-search-keywords'

export function getRepositoryDefaultAgentSearchEntry(
  t: Translate = translate
): SettingsSearchEntry {
  return {
    title: t('components.RepositoryDefaultAgentSection.title', 'Default agent'),
    description: t(
      'components.RepositoryDefaultAgentSection.description',
      'New agent tabs, chats and workspaces in this project start with this agent. Picking another agent for one launch still wins.'
    ),
    keywords: searchKeywords(
      [
        ['components.RepositoryDefaultAgentSection.keywordAgent', 'agent'],
        ['components.RepositoryDefaultAgentSection.keywordDefault', 'default agent']
      ],
      t
    )
  }
}

export function RepositoryDefaultAgentSection({
  repo,
  updateRepo,
  forceVisible = false
}: {
  repo: Repo
  updateRepo: (
    repoId: string,
    updates: { defaultTuiAgent: Repo['defaultTuiAgent'] | null }
  ) => void | Promise<boolean>
  forceVisible?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const entry = getRepositoryDefaultAgentSearchEntry(t)
  const [saveFailed, setSaveFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  // The agents installed where this project runs, not on this computer.
  const { detectedIds, isLoading } = useDetectedAgents(
    agentDetectionTargetForHost(getRepoExecutionHostId(repo)),
    'enabled'
  )
  const catalog = getAgentCatalog()
  const installed =
    detectedIds === null && !isLoading
      ? catalog
      : catalog.filter((agent) => detectedIds?.includes(agent.id))
  return (
    <SearchableSetting
      title={entry.title}
      description={entry.description}
      keywords={[repo.displayName, ...(entry.keywords ?? [])]}
      className="space-y-2 py-3"
      forceVisible={forceVisible}
    >
      <DefaultAgentSetting
        value={normalizeProjectDefaultTuiAgent(repo.defaultTuiAgent) ?? null}
        loading={saving}
        agents={installed}
        catalog={catalog}
        autoLabel={t('components.RepositoryDefaultAgentSection.inherit', 'Global default')}
        onChange={(next) => {
          setSaveFailed(false)
          setSaving(true)
          void Promise.resolve(updateRepo(repo.id, { defaultTuiAgent: next }))
            .then((saved) => setSaveFailed(saved === false))
            .catch(() => setSaveFailed(true))
            .finally(() => setSaving(false))
        }}
      />
      <p className="text-xs text-muted-foreground">{entry.description}</p>
      {saveFailed ? (
        <p role="alert" className="text-xs text-destructive">
          {t(
            'components.RepositoryDefaultAgentSection.saveFailed',
            "Couldn't save the default agent. The Orca on this project's host may need an update."
          )}
        </p>
      ) : null}
    </SearchableSetting>
  )
}
