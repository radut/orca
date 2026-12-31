import { defineFixture } from '../../component-fixtures/component-fixture'
import type { DashboardCard } from '../../../../shared/agent-status/presentation/dashboard-snapshot'
import { AgentWallGrid } from './AgentWallGrid'
import { AgentWallTile } from './AgentWallTile'

const NOW = Date.now()
const base: DashboardCard = {
  paneKey: 'a',
  ptyId: null,
  agentType: 'claude',
  bucket: 'working',
  dotState: 'working',
  task: '',
  repoId: 'repo-a',
  worktreeId: 'wt-a',
  tabId: 'tab-a',
  leafId: null,
  repoName: 'example-app',
  worktreeName: 'feature-one',
  startedAt: NOW - 600_000,
  finishedAt: null,
  stateChangedAt: NOW - 120_000,
  unseen: false
}

// Invented sample agents only.
const CARDS: DashboardCard[] = [
  {
    ...base,
    paneKey: 'ask-1',
    bucket: 'attention',
    dotState: 'waiting',
    conversationName: 'Pick a cache strategy',
    stateChangedAt: NOW - 900_000,
    askSummary: 'Should the cache live in memory or on disk?'
  },
  {
    ...base,
    paneKey: 'ask-2',
    agentType: 'codex',
    bucket: 'attention',
    dotState: 'blocked',
    conversationName: 'Run migrations',
    repoName: 'sample-service',
    stateChangedAt: NOW - 60_000,
    askSummary: 'Allow running the migration command?'
  },
  {
    ...base,
    paneKey: 'done-1',
    bucket: 'done',
    dotState: 'done',
    unseen: true,
    conversationName: 'Tidy the settings page',
    lastAgentMessage: 'Done. I split the form into three sections and added labels to every field.'
  },
  {
    ...base,
    paneKey: 'work-1',
    conversationName: 'Write the import parser',
    lastAgentMessage:
      'Reading the sample files to learn the column layout before writing the parser.'
  },
  {
    ...base,
    paneKey: 'work-2',
    agentType: 'gemini',
    worktreeName: 'docs',
    lastAgentMessage: 'Updating the getting started guide.'
  },
  {
    ...base,
    paneKey: 'idle-1',
    bucket: 'idle',
    dotState: 'idle',
    conversationName: 'Shell agent',
    stateChangedAt: NOW - 7_200_000
  }
]

export const wall = defineFixture({
  width: 900,
  render: () => (
    <AgentWallGrid cards={CARDS} scope="" repoIconsByRepoId={undefined} onOpen={() => {}} />
  )
})

export const loneTile = defineFixture({
  width: 300,
  render: () => (
    <AgentWallTile
      id="step-2"
      agentType="claude"
      title="Step 2: review"
      context="Saved flow"
      state="working"
      message="Checking the changed files."
      timeLabel="2m"
    />
  )
})
