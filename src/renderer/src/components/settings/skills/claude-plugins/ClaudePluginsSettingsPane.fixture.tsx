import { defineFixture } from '../../../../component-fixtures/component-fixture'
import type {
  ClaudeAvailablePlugin,
  ClaudePluginInventory
} from '../../../../../../shared/claude-plugins/claude-plugin-manager-contract'
import { ClaudePluginsSettingsContent } from './ClaudePluginsSettingsPane'
import type { ClaudePluginsController } from './use-claude-plugins'

const inventory: ClaudePluginInventory = {
  installed: [
    {
      id: 'lint-coach@acme-tools',
      name: 'lint-coach',
      marketplace: 'acme-tools',
      version: '2.4.0',
      scope: 'user',
      enabled: true,
      description: 'Explains lint failures and proposes minimal fixes.',
      builtin: false
    },
    {
      id: 'release-notes@acme-tools',
      name: 'release-notes',
      marketplace: 'acme-tools',
      version: '0.9.1',
      scope: 'user',
      enabled: false,
      description: 'Drafts release notes from merged changes.',
      builtin: false
    },
    {
      id: 'cc-plugin-verbs@builtin',
      name: 'Spinner verbs',
      marketplace: 'builtin',
      version: null,
      scope: 'user',
      enabled: true,
      description: 'The words beside the spinner',
      builtin: true
    }
  ],
  marketplaces: [
    { name: 'acme-tools', source: 'acme/claude-plugins' },
    { name: 'team-local', source: '/home/dev/team-plugins' }
  ]
}

const available: ClaudeAvailablePlugin[] = [
  {
    id: 'sql-review@acme-tools',
    name: 'sql-review',
    marketplace: 'acme-tools',
    version: '1.2.0',
    description: 'Reviews migrations for locking and index problems.'
  },
  {
    id: 'changelog@team-local',
    name: 'changelog',
    marketplace: 'team-local',
    version: null,
    description: 'Keeps CHANGELOG.md in the team format.'
  }
]

function controller(overrides: Partial<ClaudePluginsController>): ClaudePluginsController {
  return {
    load: { state: 'ready', inventory },
    busyKeys: new Set(),
    actionError: null,
    dismissActionError: () => {},
    reload: () => {},
    run: async () => true,
    ...overrides
  }
}

function Frame({ value }: { value: ClaudePluginsController }): React.JSX.Element {
  return (
    <div className="settings-view-shell bg-background p-6 text-foreground">
      <ClaudePluginsSettingsContent
        controller={value}
        hostLabel="dev-box"
        hostAvailable
        loadAvailable={async () => available}
      />
    </div>
  )
}

export const installed = defineFixture({
  width: 760,
  render: () => (
    <Frame value={controller({ busyKeys: new Set(['plugin:release-notes@acme-tools']) })} />
  )
})

export const commandFailed = defineFixture({
  width: 760,
  render: () => (
    <Frame
      value={controller({
        actionError:
          'Failed to update plugin "lint-coach@acme-tools": Plugin "lint-coach" not found in marketplace "acme-tools".'
      })}
    />
  )
})

export const installDialog = defineFixture({
  width: 760,
  render: () => <Frame value={controller({})} />,
  interact: async (frame) => {
    const install = [...frame.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('Install plugin')
    )
    install?.click()
    for (let i = 0; i < 40; i += 1) {
      if (frame.ownerDocument.querySelector('[role="dialog"] li')) {
        break
      }
      await new Promise((resolve) => setTimeout(resolve, 25))
    }
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
})
