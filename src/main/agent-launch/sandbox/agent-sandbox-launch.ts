import { dirname, join } from 'node:path'
import type { Repo } from '../../../shared/repository/repo-types'
import type { TuiAgent } from '../../../shared/agent-launch/catalog/tui-agent'
import {
  quoteStartupArg,
  type AgentStartupShell
} from '../../../shared/agent-launch/startup/tui-agent-startup-shell'
import { parseWorkspaceKey } from '../../../shared/workspace/identity/workspace-scope'
import { splitWorktreeIdForFilesystem } from '../../../shared/worktree/id'
import { sanitizeAgentSandboxPolicy } from '../../../shared/agent-launch/sandbox/agent-sandbox-policy'
import { installedManagedAgentCommand } from '../../managed-agent-cli/managed-agent-cli-registry'
import type { PtySpawnOptions } from '../../providers/pty/provider-contract'

const AGENT_STATE_PATHS: Partial<Record<TuiAgent, string[]>> = {
  claude: [
    '.claude',
    '.claude.json',
    '.config/claude',
    '.local/share/claude',
    '.local/state/claude'
  ],
  'claude-agent-teams': ['.claude', '.claude.json', '.local/share/claude', '.local/state/claude'],
  codex: ['.codex'],
  opencode: ['.config/opencode', '.local/share/opencode', '.local/state/opencode'],
  opencode2: ['.config/opencode', '.local/share/opencode', '.local/state/opencode'],
  cursor: ['.cursor', '.config/cursor', '.local/share/cursor-agent'],
  droid: ['.factory'],
  'qwen-code': ['.qwen'],
  copilot: ['.copilot', '.config/github-copilot'],
  aug: ['.augment'],
  rovo: ['.rovodev'],
  'mistral-vibe': ['.vibe']
}

/** Home-relative paths an agent keeps its sessions, logins and settings in. */
export function agentSandboxStatePaths(agent: TuiAgent): string[] {
  const own = AGENT_STATE_PATHS[agent] ?? [
    `.${agent}`,
    `.config/${agent}`,
    `.local/share/${agent}`,
    `.local/state/${agent}`
  ]
  return [...own, '.npm']
}

/** Worktree files another tool runs or loads outside the sandbox the next time it opens the project. */
export const AGENT_SANDBOX_PROTECTED_FILES = [
  '.mcp.json',
  '.envrc',
  'mise.toml',
  '.vscode/tasks.json',
  '.cursor/mcp.json',
  '.gemini/settings.json',
  '.claude/settings.json',
  '.claude/settings.local.json'
]
const PROTECTED_PARENT_DIRS = ['.vscode', '.cursor', '.gemini', '.claude']

// Runs on the host that owns the shell, so SSH remotes resolve their own HOME, TMPDIR and git dir.
// Single line without backslashes: fish reads the same single-quoted text as POSIX shells.
const SANDBOX_SCRIPT = [
  'net=$1; wt=$2; fb=$3; cmd=$4; shift 4;',
  'fail() { echo "Orca sandbox: $1 The agent was not started." >&2; exit 126; };',
  'os=$(uname -s);',
  '[ -d "$wt" ] || wt=$PWD;',
  'gc=$(git -C "$wt" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) || gc=;',
  'gd=$(git -C "$wt" rev-parse --absolute-git-dir 2>/dev/null) || gd=;',
  // Git runs hooks and config commands outside the sandbox later, so these stay read-only.
  '[ -n "$gc" ] && mkdir -p "$gc/hooks" 2>/dev/null;',
  'g1=${gc:+$gc/hooks}; g2=${gc:+$gc/config}; g3=${gd:+$gd/config.worktree}; g4=; [ -f "$wt/.git" ] && g4=$wt/.git;',
  // Other tools run these project files outside the sandbox, so they stay read-only too; IFS splits lists on newlines only.
  'nl=$(echo x; echo y); nl=${nl#x}; nl=${nl%y}; IFS=$nl; set -f; ro=; pn=;',
  'for p in "$g1" "$g2" "$g3" "$g4"; do [ -n "$p" ] && ro="$ro$p$nl"; done;',
  `for f in ${AGENT_SANDBOX_PROTECTED_FILES.join(' ')}; do ro="$ro$wt/$f$nl"; done;`,
  `for f in ${PROTECTED_PARENT_DIRS.join(' ')}; do pn="$pn$wt/$f$nl"; done;`,
  // Nested repos, bounded so big trees stay fast; symlinked .git entries are never pinned writable.
  'for d in $(find -H "$wt" -mindepth 1 -maxdepth 4 -name node_modules -prune -o -name .git -prune -print 2>/dev/null); do [ "$d" = "$wt/.git" ] && continue;',
  'if [ -L "$d" ]; then :; elif [ -f "$d" ]; then ro="$ro$d$nl"; l=; read -r l 2>/dev/null < "$d"; l=${l#gitdir: }; case $l in "") continue;; /*) ;; *) l=$(dirname "$d")/$l;; esac; d=$l;',
  'else pn="$pn$d$nl"; mkdir -p "$d/hooks" 2>/dev/null; fi; ro="$ro$d/hooks$nl$d/config$nl"; done;',
  'n=$#; for p in "$@"; do set -- "$@" "$HOME/$p"; done; shift $n;',
  'set -- "$@" "$wt" "$gc" "${TMPDIR:-/tmp}" /tmp "$HOME/.cache" "$CLAUDE_CONFIG_DIR" "$CODEX_HOME";',
  '[ "$os" = Darwin ] && set -- "$@" "$HOME/Library/Caches";',
  // Drops empty, relative and bare "/" entries so no setting can make the whole disk writable.
  'n=$#; for p in "$@"; do case $p in /?*) set -- "$@" "$p";; esac; done; shift $n;',
  'case $os in',
  'Linux) bw=$(command -v bwrap 2>/dev/null) || bw=;',
  'if [ -z "$bw" ] && [ -n "$fb" ] && [ -x "$fb" ]; then bw=$fb; fi;',
  '[ -n "$bw" ] || fail "bubblewrap (bwrap) is not installed on this host. Install it, or turn off the sandbox in Project Settings.";',
  'n=$#; for p in "$@"; do set -- "$@" --bind-try "$p" "$p"; done; shift $n;',
  // Binding a parent onto itself makes it a mount point, which cannot be renamed away to swap the protected file out.
  'for p in $pn; do [ -d "$p" ] && [ ! -L "$p" ] && set -- "$@" --bind-try "$p" "$p"; done;',
  // bwrap cannot mount over a path through an absolute symlink, so bind the resolved target; unresolvable paths do not exist.
  'for p in $ro; do r=$(readlink -f "$p" 2>/dev/null) && [ -n "$r" ] && set -- "$@" --ro-bind-try "$r" "$r"; done;',
  '[ "$net" = local-only ] && set -- --unshare-net "$@";',
  'exec "$bw" --die-with-parent --ro-bind / / --dev-bind /dev /dev "$@" --chdir "$PWD" -- /bin/sh -c "$cmd";;',
  'Darwin) [ -x /usr/bin/sandbox-exec ] || fail "sandbox-exec is missing on this Mac.";',
  'q=\'"\'; prof="(version 1)(allow default)(deny file-write*)(allow file-write* (subpath ${q}/dev${q})";',
  'rp() { if [ -d "$1" ]; then (cd "$1" && pwd -P); elif [ -d "$(dirname "$1")" ]; then d=$(cd "$(dirname "$1")" && pwd -P) && echo "$d/$(basename "$1")"; fi; };',
  'n=$#; i=0; for p in "$@"; do i=$((i+1)); set -- "$@" -D "W$i=$p"; prof="$prof (subpath (param ${q}W$i${q}))";',
  'r=$(rp "$p"); if [ -n "$r" ] && [ "$r" != "$p" ]; then set -- "$@" -D "R$i=$r"; prof="$prof (subpath (param ${q}R$i${q}))"; fi; done; shift $n;',
  'rl() { rf=$1; rk=0; while [ -L "$rf" ] && [ $rk -lt 8 ]; do rt=$(readlink "$rf"); case $rt in /*) rf=$rt;; *) rf=$(dirname "$rf")/$rt;; esac; rk=$((rk+1)); done; echo "$rf"; };',
  'prof="$prof)"; dz=; i=0; for p in $ro; do i=$((i+1)); set -- "$@" -D "G$i=$p"; dz="$dz (subpath (param ${q}G$i${q}))";',
  'r=$(rp "$p"); if [ -n "$r" ] && [ "$r" != "$p" ]; then set -- "$@" -D "H$i=$r"; dz="$dz (subpath (param ${q}H$i${q}))"; fi;',
  // Seatbelt checks the resolved path, so a symlinked config file also denies its target.
  't=$(rl "$p"); [ "$t" != "$p" ] && t=$(rp "$t") && [ -n "$t" ] && set -- "$@" -D "T$i=$t" && dz="$dz (subpath (param ${q}T$i${q}))"; done;',
  // Denying the parent node itself blocks renaming it away or a prepared directory into its place, even when missing.
  'i=0; for p in $pn; do i=$((i+1)); set -- "$@" -D "P$i=$p"; dz="$dz (literal (param ${q}P$i${q}))";',
  'r=$(rp "$p"); if [ -n "$r" ] && [ "$r" != "$p" ]; then set -- "$@" -D "Q$i=$r"; dz="$dz (literal (param ${q}Q$i${q}))"; fi; done;',
  '[ -n "$dz" ] && prof="$prof(deny file-write*$dz)";',
  '[ "$net" = local-only ] && prof="$prof(deny network-outbound)(allow network-outbound (remote ip ${q}localhost:*${q}) (remote unix-socket))";',
  'exec /usr/bin/sandbox-exec -p "$prof" "$@" /bin/sh -c "$cmd";;',
  '*) fail "This operating system is not supported yet.";;',
  'esac'
].join(' ')

export const AGENT_SANDBOX_UNSUPPORTED_NOTICE =
  'Orca sandbox is not supported on Windows yet; this agent runs without it.\r\n'

/** Orca's own Codex ships a bubblewrap; it stands in when the host has none on PATH. */
function bundledBubblewrap(): string {
  const codex = process.platform === 'linux' ? installedManagedAgentCommand('codex') : null
  return codex ? join(dirname(dirname(codex)), 'codex-resources', 'bwrap') : ''
}

export function buildAgentSandboxCommand(input: {
  command: string
  agent: TuiAgent
  network: 'allow' | 'local-only'
  worktreePath: string
  bundledBwrap: string
}): string {
  const args = [
    SANDBOX_SCRIPT,
    'orca-sandbox',
    input.network,
    input.worktreePath,
    input.bundledBwrap,
    input.command,
    ...agentSandboxStatePaths(input.agent)
  ]
  return `/bin/sh -c ${args.map((arg) => quoteStartupArg(arg, 'posix')).join(' ')}`
}

export type AgentSandboxRepoLookup = {
  getRepo?: (repoId: string) => Pick<Repo, 'agentSandbox'> | undefined
}

/** Wraps a fresh agent command when its repo opted in; folder workspaces and plain shells stay as they are. */
export function applyAgentSandboxToSpawn(
  input: {
    args: { worktreeId?: string; connectionId?: string | null }
    store: AgentSandboxRepoLookup | undefined
  },
  launchAgent: TuiAgent | undefined,
  shell: AgentStartupShell,
  spawnOptions: Pick<PtySpawnOptions, 'command' | 'startupNotice'>
): void {
  const { worktreeId } = input.args
  const connectionId = input.args.connectionId ?? undefined
  const command = spawnOptions.command
  const scope = worktreeId ? parseWorkspaceKey(worktreeId) : null
  if (!launchAgent || command === undefined || !worktreeId || scope?.type === 'folder') {
    return
  }
  const worktree = splitWorktreeIdForFilesystem(
    scope?.type === 'worktree' ? scope.worktreeId : worktreeId
  )
  const policy =
    worktree && sanitizeAgentSandboxPolicy(input.store?.getRepo?.(worktree.repoId)?.agentSandbox)
  if (!worktree || !policy) {
    return
  }
  if (shell !== 'posix' || (process.platform === 'win32' && !connectionId)) {
    spawnOptions.startupNotice =
      (spawnOptions.startupNotice ?? '') + AGENT_SANDBOX_UNSUPPORTED_NOTICE
    return
  }
  spawnOptions.command = buildAgentSandboxCommand({
    command,
    agent: launchAgent,
    network: policy.network,
    worktreePath: worktree.worktreePath,
    bundledBwrap: connectionId ? '' : bundledBubblewrap()
  })
}
