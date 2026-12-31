import { describe, expect, it } from 'vitest'
import { getRepoExecutionHostId } from '../../../../../src/shared/execution-host/execution-host'
import { buildNewWorkspaceProjectOptions } from './new-workspace-project-targets'
import { searchNewWorkspaceProjectOptions } from './new-workspace-project-search'

const upstream = { owner: 'stablyai', repo: 'orca' }
const repos = [
  { id: 'local', displayName: 'orca', path: '/src/orca', upstream },
  { id: 'ssh', displayName: 'orca', path: '/home/dev/orca', connectionId: 'build-box', upstream },
  { id: 'docs', displayName: 'docs', path: '/src/docs' }
]
const hostLabelFor = (repo: (typeof repos)[number]) =>
  repo.connectionId ? 'build-box' : 'This Mac'

describe('searchNewWorkspaceProjectOptions', () => {
  const options = buildNewWorkspaceProjectOptions(repos)

  it('filters projects by name as you type', () => {
    const result = searchNewWorkspaceProjectOptions(options, repos, 'orc', hostLabelFor)
    expect(result.map((option) => option.label)).toEqual(['orca'])
  })

  it('suggests only that host when host and project are typed', () => {
    const [only, ...rest] = searchNewWorkspaceProjectOptions(
      options,
      repos,
      'build orca',
      hostLabelFor
    )
    expect(rest).toEqual([])
    expect(only).toMatchObject({ label: 'orca', detail: 'build-box · stablyai/orca' })
    expect(getRepoExecutionHostId(only.repo)).toBe(getRepoExecutionHostId(repos[1]))
  })

  it('ranks a project named like the query above projects that match only through the host', () => {
    const linuxRepos = [
      { id: 'api', displayName: 'api', path: '/src/api' },
      { id: 'kernel', displayName: 'linux', path: '/src/linux' }
    ]
    const result = searchNewWorkspaceProjectOptions(
      buildNewWorkspaceProjectOptions(linuxRepos),
      linuxRepos,
      'linux',
      () => 'Local Linux'
    )
    expect(result.map((option) => option.label)).toEqual(['linux', 'api'])
  })
})
