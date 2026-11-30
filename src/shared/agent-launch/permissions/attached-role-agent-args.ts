import type { TuiAgent } from '../catalog/tui-agent'
import {
  quoteStartupArg,
  tokenizeStartupCommand,
  type AgentStartupShell
} from '../startup/tui-agent-startup-shell'

/** The roles an attached agent runs in (arch §10) that its agent CLI is told to hold to. */
export type AttachedLaunchRole = 'tester' | 'reviewer'

// Git commands that write, as Claude Code permission rules.
const GIT_WRITES = [
  'commit',
  'push',
  'pull',
  'reset',
  'checkout',
  'switch',
  'restore',
  'stash',
  'add',
  'rm',
  'mv',
  'merge',
  'rebase',
  'cherry-pick',
  'revert',
  'clean',
  'tag',
  'branch',
  'am',
  'apply',
  'worktree',
  'config',
  'update-ref',
  'update-index',
  'gc',
  'prune'
].map((sub) => `Bash(git ${sub}:*)`)

const FILE_WRITES = ['Edit', 'Write', 'MultiEdit', 'NotebookEdit']

/** Claude Code's deny rules for the role (they hold in every permission mode). */
export function claudeRoleDenyRules(role: AttachedLaunchRole): string[] {
  return role === 'reviewer' ? [...FILE_WRITES, ...GIT_WRITES] : GIT_WRITES
}

// Codex flags that set or bypass its sandbox and approvals; a reviewer's launch replaces them.
const CODEX_POLICY_FLAGS = new Set([
  '--dangerously-bypass-approvals-and-sandbox',
  '--approve-for-me',
  '--full-auto',
  '--yolo'
])
const CODEX_POLICY_OPTIONS = new Set(['--sandbox', '-s', '--ask-for-approval', '-a'])

function withoutCodexPolicy(tokens: readonly string[]): string[] {
  const kept: string[] = []
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]
    const name = token.split('=')[0]
    if (CODEX_POLICY_FLAGS.has(token)) {
      continue
    }
    if (CODEX_POLICY_OPTIONS.has(name)) {
      i += token.includes('=') ? 0 : 1
      continue
    }
    kept.push(token)
  }
  return kept
}

/**
 * The launch arguments an attached agent runs with, from its resolved ones (arch §10): Claude gets
 * per-launch settings whose deny rules refuse git writes (and, for a reviewer, file edits); a Codex
 * reviewer runs in Codex's OS sandbox read-only, never asking (its bypass or auto flags removed). A
 * Codex tester keeps its arguments (a workspace-write sandbox would not protect tracked files).
 * Other agents get nothing here: the git guard in their env is what holds them.
 */
export function withAttachedRoleArgs(
  agentArgs: string | null,
  agent: TuiAgent,
  role: AttachedLaunchRole,
  shell: AgentStartupShell
): string | null {
  const tokenized = tokenizeStartupCommand(agentArgs ?? '', shell)
  if (!tokenized.ok) {
    throw new Error(`Could not read ${agent}'s launch arguments to hold it to its ${role} role.`)
  }
  const quote = (token: string) => quoteStartupArg(token, shell)
  if (agent === 'claude' || agent === 'claude-agent-teams') {
    const settings = JSON.stringify({ permissions: { deny: claudeRoleDenyRules(role) } })
    return [...tokenized.tokens, '--settings', settings].map(quote).join(' ')
  }
  if (agent === 'codex' && role === 'reviewer') {
    const tokens = withoutCodexPolicy(tokenized.tokens)
    return [...tokens, '--sandbox', 'read-only', '--ask-for-approval', 'never'].map(quote).join(' ')
  }
  return agentArgs
}

/** A launch's resolved inputs with an attached agent's role written into its arguments (arch §10);
 *  unchanged without a role. */
export function withRoleArgs<
  I extends { agent: TuiAgent; agentArgs: string | null; shell: AgentStartupShell | undefined }
>(role: AttachedLaunchRole | undefined, inputs: I): I {
  return role
    ? {
        ...inputs,
        agentArgs: withAttachedRoleArgs(
          inputs.agentArgs,
          inputs.agent,
          role,
          inputs.shell ?? 'posix'
        )
      }
    : inputs
}
