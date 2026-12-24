import type { Repo } from '../../../../../shared/repository/repo-types'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import { RepositoryAgentSandboxSection } from './RepositoryAgentSandboxSection'

function fixture(agentSandbox: Repo['agentSandbox'], isLocalWindowsProject = false) {
  const repo: Repo = {
    id: 'repo-1',
    path: '/repos/acme-web',
    displayName: 'acme-web',
    badgeColor: '#3b82f6',
    addedAt: 0,
    ...(agentSandbox ? { agentSandbox } : {})
  }
  return defineFixture({
    width: 640,
    render: () => (
      <RepositoryAgentSandboxSection
        repo={repo}
        updateRepo={() => {}}
        isLocalWindowsProject={isLocalWindowsProject}
      />
    )
  })
}

export const off = fixture(undefined)
export const localOnly = fixture({ network: 'local-only' })
export const windows = fixture({ network: 'allow' }, true)
