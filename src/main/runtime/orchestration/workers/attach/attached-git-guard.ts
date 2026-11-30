import { access, chmod, constants, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { WorkerAttachRole } from '../../../../../shared/orchestration/workers/worker-attach-contract'

// Git runs these with sh on every platform (Git for Windows ships it). A reference transaction
// aborted in "prepared" changes no ref: no commit, reset, checkout of a branch, stash, merge,
// rebase, tag or branch edit; pre-push refuses before anything is sent.
const REFUSE = (what: string) => `#!/bin/sh
echo "Orca: this attached agent may not ${what}; ask the worker it is attached to." >&2
exit 1
`
const HOOKS: Readonly<Record<string, string>> = {
  'reference-transaction': `#!/bin/sh
[ "$1" = "prepared" ] || exit 0
echo "Orca: this attached agent may not change git refs (commit, reset, checkout, stash, merge, push); ask the worker it is attached to." >&2
exit 1
`,
  'pre-commit': REFUSE('commit'),
  'pre-merge-commit': REFUSE('merge'),
  'pre-rebase': REFUSE('rebase'),
  'pre-push': REFUSE('push'),
  'pre-applypatch': REFUSE('apply patches as commits')
}

// Read-only git: these subcommands (and the listed read forms of a few others) run; anything else
// is refused before git starts, so nothing touches the index or the tree. The hooks above still
// hold for a git called by its full path.
const READ_COMMANDS = [
  'status',
  'log',
  'diff',
  'show',
  'blame',
  'annotate',
  'grep',
  'ls-files',
  'ls-tree',
  'ls-remote',
  'rev-parse',
  'rev-list',
  'describe',
  'cat-file',
  'merge-base',
  'shortlog',
  'name-rev',
  'for-each-ref',
  'show-ref',
  'count-objects',
  'check-ignore',
  'check-attr',
  'var',
  'help',
  'version',
  'whatchanged',
  'range-diff',
  'diff-tree',
  'diff-index',
  'diff-files',
  'show-branch',
  'verify-commit',
  'verify-tag'
]

function gitShim(realGit: string): string {
  return `#!/bin/sh
# Orca: read-only git for an attached agent (arch §10).
real=${JSON.stringify(realGit)}
sub=""; skip=""
for a in "$@"; do
  if [ -n "$skip" ]; then skip=""; continue; fi
  case "$a" in
    -c|-C|--git-dir|--work-tree|--namespace) skip=1 ;;
    -*) ;;
    *) sub="$a"; break ;;
  esac
done
case "$sub" in
  ""|${READ_COMMANDS.join('|')}) exec "$real" "$@" ;;
  branch|tag|remote|stash|worktree|config|reflog|submodule)
    for a in "$@"; do
      case "$a" in
        -d|-D|-m|-M|-c|-C|-f|--delete|--move|--copy|--force|--add|--set-upstream-to=*|--unset-upstream|push|pop|apply|drop|clear|store|create|save|add|remove|move|prune|lock|unlock|repair|rename|set-url|set-head|update|delete|expire|--unset|--unset-all|--replace-all|--add=*|init|deinit|sync|foreach|absorbgitdirs)
          echo "Orca: this attached agent may not run 'git $sub $a'; ask the worker it is attached to." >&2; exit 1 ;;
      esac
    done
    exec "$real" "$@" ;;
  *) echo "Orca: this attached agent may only read git ('git $sub' changes the repository or its files); ask the worker it is attached to." >&2; exit 1 ;;
esac
`
}

/** Per-agent directories an attached tester or reviewer writes to instead of shared ones. */
export type AttachedAgentDirs = { root: string; tmp: string; cache: string; out: string }

/** The first executable of that name on this process's PATH, or null. */
async function findOnPath(name: string): Promise<string | null> {
  for (const dir of (process.env.PATH ?? '').split(delimiter).filter(Boolean)) {
    const candidate = join(dir, name)
    const ok = await access(candidate, constants.X_OK).then(
      () => true,
      () => false
    )
    if (ok) {
      return candidate
    }
  }
  return null
}

async function writeHooks(dir: string): Promise<void> {
  await mkdir(dir, { recursive: true })
  await Promise.all(
    Object.entries(HOOKS).map(async ([name, body]) => {
      const path = join(dir, name)
      await writeFile(path, body, 'utf8')
      await chmod(path, 0o755)
    })
  )
}

/**
 * The launch environment that holds an attached agent to its role (arch §10). Every git it runs
 * reads `core.hooksPath` from the environment, so Orca's hooks refuse ref changes and pushes
 * however the agent calls git; GIT_OPTIONAL_LOCKS=0 keeps its reads off the index lock; its temp,
 * cache and output go to its own directories. What a shell can still do (edit tracked files, write
 * the index with `git add`, write build output to hard-coded paths) is not enforced here.
 */
export async function attachedLaunchEnv(
  role: WorkerAttachRole
): Promise<{ env: Record<string, string>; dirs: AttachedAgentDirs } | null> {
  if (role === 'peer') {
    return null
  }
  const root = join(tmpdir(), 'orca-attached', randomUUID())
  const dirs = {
    root,
    tmp: join(root, 'tmp'),
    cache: join(root, 'cache'),
    out: join(root, 'out')
  }
  const hooks = join(root, 'git-hooks')
  const bin = join(root, 'bin')
  await Promise.all([dirs.tmp, dirs.cache, dirs.out, bin].map((d) => mkdir(d, { recursive: true })))
  await writeHooks(hooks)
  const realGit = await findOnPath('git')
  // Windows shells do not run a sh shim; there the hooks are what holds.
  const shimmed = realGit !== null && process.platform !== 'win32'
  if (shimmed) {
    await writeFile(join(bin, 'git'), gitShim(realGit), 'utf8')
    await chmod(join(bin, 'git'), 0o755)
  }
  return {
    dirs,
    env: {
      GIT_OPTIONAL_LOCKS: '0',
      GIT_CONFIG_COUNT: '1',
      GIT_CONFIG_KEY_0: 'core.hooksPath',
      GIT_CONFIG_VALUE_0: hooks,
      TMPDIR: dirs.tmp,
      TMP: dirs.tmp,
      TEMP: dirs.tmp,
      XDG_CACHE_HOME: dirs.cache,
      npm_config_cache: join(dirs.cache, 'npm'),
      ...(shimmed ? { PATH: `${bin}${delimiter}${process.env.PATH ?? ''}` } : {}),
      ORCA_ATTACHED_ROLE: role,
      ORCA_ATTACHED_OUTPUT_DIR: dirs.out
    }
  }
}
