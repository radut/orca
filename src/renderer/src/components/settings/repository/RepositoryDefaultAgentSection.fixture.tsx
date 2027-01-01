import type { Repo } from '../../../../../shared/repository/repo-types'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import { RepositoryDefaultAgentSection } from './RepositoryDefaultAgentSection'

function fixture(defaultTuiAgent?: Repo['defaultTuiAgent'], open = false) {
  const repo: Repo = {
    id: 'repo-1',
    path: '/repos/acme-api',
    displayName: 'acme-api',
    badgeColor: '#3b82f6',
    addedAt: 0,
    ...(defaultTuiAgent ? { defaultTuiAgent } : {})
  }
  return defineFixture({
    width: 560,
    render: () => <RepositoryDefaultAgentSection repo={repo} updateRepo={() => {}} />,
    ...(open
      ? {
          interact: async (frame: HTMLElement) => {
            frame.querySelector<HTMLButtonElement>('[role="combobox"]')?.click()
          }
        }
      : {})
  })
}

export const inherit = fixture()
export const picked = fixture('codex')
export const open = fixture(undefined, true)
