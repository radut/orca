import { defineFixture } from '../../../component-fixtures/component-fixture'
import { LocalPortRow } from './local-port-row'
import type { WorkspacePort } from '../../../../../shared/workspace/ports/workspace-ports'

const PORT: WorkspacePort = {
  id: 'fixture-5173',
  kind: 'workspace',
  bindHost: '127.0.0.1',
  connectHost: 'localhost',
  port: 5173,
  pid: 4242,
  processName: 'node',
  protocol: 'http',
  owner: {
    worktreeId: 'repo::/work/app',
    repoId: 'repo',
    displayName: 'app',
    path: '/work/app',
    confidence: 'cwd'
  }
}

const noop = (): void => {}

export const shared = defineFixture({
  width: 300,
  render: () => (
    <div className="px-3">
      <LocalPortRow
        port={PORT}
        onStop={noop}
        onShowDetails={noop}
        share={{
          port: 5173,
          expiresAt: new Date(2026, 0, 1, 14, 5).getTime(),
          link: 'orca://ports/share?host=0123456789abcdef0123456789abcdef&port=5173'
        }}
        onShare={noop}
        onRevokeShare={noop}
      />
    </div>
  )
})
