import { useState } from 'react'
import { translate } from '@/i18n/i18n'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import type { Repo } from '../../../../../shared/repository/repo-types'
import {
  parseAgentToolNames,
  type AgentToolAllowlistRule,
  type AgentToolAllowlistUnmatched,
  type RepoToolAllowlist
} from '../../../../../shared/agent-launch/permissions/agent-tool-allowlist'
import { Textarea } from '../../ui/textarea'
import { SearchableSetting } from '../section-layout/SearchableSetting'
import { SettingsSegmentedControl } from '../form-controls/SettingsFormControls'
import type { SettingsSearchEntry } from '../search/settings-search'

const EMPTY_RULE: AgentToolAllowlistRule = { tools: [], unmatched: 'ask' }

export function getRepositoryToolAllowlistSearchEntry(
  t: Translate = translate
): SettingsSearchEntry {
  return {
    title: t('settings.repositoryToolAllowlist.title', 'Tool allowlist'),
    description: t(
      'settings.repositoryToolAllowlist.description',
      'Claude chats in this project run listed tools without asking. It applies only where the chat would ask (Ask, Accept edits, Auto); Full access and questions to you are unchanged.'
    ),
    keywords: [
      t('settings.repositoryToolAllowlist.keywordPermissions', 'permissions'),
      t('settings.repositoryToolAllowlist.keywordTools', 'tools'),
      t('settings.repositoryToolAllowlist.keywordMcp', 'MCP')
    ]
  }
}

function RuleEditor({
  rule,
  label,
  onSave
}: {
  rule: AgentToolAllowlistRule
  label: string
  onSave: (rule: AgentToolAllowlistRule) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [draft, setDraft] = useState(rule.tools.join('\n'))
  return (
    <div className="space-y-2">
      <Textarea
        aria-label={label}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => {
          const tools = parseAgentToolNames(draft)
          setDraft(tools.join('\n'))
          if (tools.join('\n') !== rule.tools.join('\n')) {
            onSave({ ...rule, tools })
          }
        }}
        variant="code"
        rows={3}
      />
      <div className="flex items-center gap-2">
        <span className="text-xs text-muted-foreground">
          {t('settings.repositoryToolAllowlist.unmatched', 'Other tools')}
        </span>
        <SettingsSegmentedControl<AgentToolAllowlistUnmatched>
          value={rule.unmatched}
          onChange={(unmatched) => {
            if (unmatched !== rule.unmatched) {
              onSave({ ...rule, unmatched })
            }
          }}
          ariaLabel={t('settings.repositoryToolAllowlist.unmatched', 'Other tools')}
          size="sm"
          options={[
            { value: 'ask', label: t('settings.repositoryToolAllowlist.ask', 'Ask') },
            { value: 'deny', label: t('settings.repositoryToolAllowlist.deny', 'Refuse') }
          ]}
        />
      </div>
    </div>
  )
}

export function RepositoryToolAllowlistSection({
  repo,
  updateRepo,
  forceVisible = false
}: {
  repo: Repo
  updateRepo: (repoId: string, updates: Pick<Repo, 'toolAllowlist'>) => void | Promise<boolean>
  forceVisible?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const [saveFailed, setSaveFailed] = useState(false)
  const entry = getRepositoryToolAllowlistSearchEntry(t)
  const current: RepoToolAllowlist = repo.toolAllowlist ?? EMPTY_RULE
  const claudeRule = current.agents?.claude
  const save = async (next: RepoToolAllowlist): Promise<void> => {
    setSaveFailed(false)
    const saved = await Promise.resolve(updateRepo(repo.id, { toolAllowlist: next })).catch(
      () => false
    )
    setSaveFailed(saved === false)
  }
  const saveBase = (rule: AgentToolAllowlistRule): void =>
    void save({ ...rule, ...(current.agents ? { agents: current.agents } : {}) })
  const saveClaude = (rule: AgentToolAllowlistRule | undefined): void => {
    const { agents: _agents, ...base } = current
    void save(rule ? { ...base, agents: { claude: rule } } : base)
  }
  return (
    <SearchableSetting
      title={entry.title}
      description={entry.description}
      keywords={[repo.displayName, ...(entry.keywords ?? [])]}
      className="space-y-3"
      forceVisible={forceVisible}
    >
      <div className="space-y-1">
        <div className="text-sm font-semibold">{entry.title}</div>
        <p className="text-xs text-muted-foreground">{entry.description}</p>
        <p className="text-xs text-muted-foreground">
          {t(
            'settings.repositoryToolAllowlist.format',
            'One tool name per line, as Claude names it (Bash, Edit, mcp__server__tool). mcp__server covers all of that server’s tools.'
          )}
        </p>
      </div>
      <RuleEditor key={`${repo.id}:project`} rule={current} label={entry.title} onSave={saveBase} />
      <div className="flex items-center gap-2">
        <span className="text-xs text-muted-foreground">
          {t('settings.repositoryToolAllowlist.claude', 'Claude')}
        </span>
        <SettingsSegmentedControl<'project' | 'own'>
          value={claudeRule ? 'own' : 'project'}
          onChange={(next) => {
            if (next !== (claudeRule ? 'own' : 'project')) {
              saveClaude(next === 'own' ? EMPTY_RULE : undefined)
            }
          }}
          ariaLabel={t('settings.repositoryToolAllowlist.claudeOverride', 'Claude tool list')}
          size="sm"
          options={[
            {
              value: 'project',
              label: t('settings.repositoryToolAllowlist.useProject', 'Project list')
            },
            { value: 'own', label: t('settings.repositoryToolAllowlist.ownList', 'Own list') }
          ]}
        />
      </div>
      {claudeRule ? (
        <RuleEditor
          key={`${repo.id}:claude`}
          rule={claudeRule}
          label={t('settings.repositoryToolAllowlist.claudeOverride', 'Claude tool list')}
          onSave={saveClaude}
        />
      ) : null}
      {saveFailed ? (
        <p role="alert" className="text-xs text-destructive">
          {t('sessionHistory.settings.saveError', 'Could not save. Try again.')}
        </p>
      ) : null}
    </SearchableSetting>
  )
}
