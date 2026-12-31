import { useId, useState } from 'react'
import type { Repo } from '#shared/repository/repo-types'
import { normalizeRepoDefaultFolder } from '#shared/repository/repo-default-folder'
import type { SettingsSearchEntry } from '../../search/settings-search'
import { Label } from '../../../ui/label'
import { RepoSettingsDraftInput } from '../RepositorySettingsDraftInput'
import { SearchableSetting } from '../../section-layout/SearchableSetting'
import { useTranslate } from '@/i18n/use-translate'

export function RepositoryDefaultFolderSetting({
  repo,
  search,
  updateRepo,
  forceVisible
}: {
  repo: Repo
  search: SettingsSearchEntry
  updateRepo: (repoId: string, updates: { defaultFolder: string | null }) => unknown
  forceVisible: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const inputId = useId()
  const [invalidRepoId, setInvalidRepoId] = useState<string | null>(null)
  const invalid = invalidRepoId === repo.id
  return (
    <SearchableSetting
      title={search.title}
      description={search.description}
      keywords={search.keywords}
      className="space-y-2 py-3"
      forceVisible={forceVisible}
    >
      <Label htmlFor={inputId}>{search.title}</Label>
      <RepoSettingsDraftInput
        id={inputId}
        repoId={repo.id}
        storeValue={repo.defaultFolder ?? ''}
        placeholder={t(
          'auto.components.settings.RepositoryPane.defaultFolderPlaceholder',
          'apps/web'
        )}
        aria-invalid={invalid}
        onTextChange={() => setInvalidRepoId(null)}
        onBlur={(e) => {
          const defaultFolder = normalizeRepoDefaultFolder(e.currentTarget.value)
          if (defaultFolder === undefined) {
            setInvalidRepoId(repo.id)
            return
          }
          if (defaultFolder !== (repo.defaultFolder ?? null)) {
            void updateRepo(repo.id, { defaultFolder })
          }
        }}
        className="h-9 text-sm"
      />
      <p className={invalid ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}>
        {invalid
          ? t(
              'auto.components.settings.RepositoryPane.defaultFolderInvalid',
              'Use a path inside the worktree, such as apps/web.'
            )
          : t(
              'auto.components.settings.RepositoryPane.defaultFolderHelp',
              'New terminals and agents start in this folder of each worktree when it exists. Leave empty for the root.'
            )}
      </p>
    </SearchableSetting>
  )
}
