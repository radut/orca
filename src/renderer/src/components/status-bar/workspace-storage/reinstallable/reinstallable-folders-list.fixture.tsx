import { defineFixture } from '../../../../component-fixtures/component-fixture'
import { ReinstallableFoldersList } from './reinstallable-folders-list'

const MB = 1024 * 1024

export const review = defineFixture({
  width: 480,
  render: () => (
    <ReinstallableFoldersList
      entries={[
        {
          worktreeId: 'repo::/work/checkout-a',
          displayName: 'checkout-a',
          state: 'ready',
          skippedSmallCount: 2,
          folders: [
            { relativePath: 'node_modules/', kind: 'node-modules', sizeBytes: 1450 * MB },
            {
              relativePath: 'packages/web/node_modules/',
              kind: 'node-modules',
              sizeBytes: 312 * MB
            },
            { relativePath: 'target/', kind: 'cache-dir', sizeBytes: 2210 * MB }
          ]
        },
        {
          worktreeId: 'repo::/work/checkout-b',
          displayName: 'checkout-b',
          state: 'ready',
          skippedSmallCount: 0,
          folders: []
        },
        {
          worktreeId: 'repo::/work/checkout-c',
          displayName: 'checkout-c',
          state: 'skipped',
          reason: 'live-terminal',
          skippedSmallCount: 0,
          folders: []
        },
        {
          worktreeId: 'notes::/work/notes',
          displayName: 'notes',
          state: 'skipped',
          reason: 'folder-workspace',
          skippedSmallCount: 0,
          folders: []
        },
        {
          worktreeId: 'repo::/work/checkout-d',
          displayName: 'checkout-d',
          state: 'loading',
          skippedSmallCount: 0,
          folders: []
        }
      ]}
    />
  )
})
