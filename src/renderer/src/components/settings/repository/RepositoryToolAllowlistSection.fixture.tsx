import type { RepoToolAllowlist } from '../../../../../shared/agent-launch/permissions/agent-tool-allowlist'
import type { Repo } from '../../../../../shared/repository/repo-types'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import { RepositoryToolAllowlistSection } from './RepositoryToolAllowlistSection'

function fixture(toolAllowlist?: RepoToolAllowlist) {
  const repo: Repo = {
    id: 'repo-1',
    path: '/repos/acme-web',
    displayName: 'acme-web',
    badgeColor: '#3b82f6',
    addedAt: 0,
    ...(toolAllowlist ? { toolAllowlist } : {})
  }
  return defineFixture({
    width: 640,
    render: () => <RepositoryToolAllowlistSection repo={repo} updateRepo={() => {}} />
  })
}

export const unset = fixture()
export const claudeOwnList = fixture({
  tools: ['Bash', 'Edit'],
  unmatched: 'ask',
  agents: { claude: { tools: ['Read', 'mcp__github'], unmatched: 'deny' } }
})
