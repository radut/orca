import { execFileSync, spawnSync } from 'node:child_process'
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { AGENT_SANDBOX_PROTECTED_FILES, buildAgentSandboxCommand } from './agent-sandbox-launch'

const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})

/** Runs the wrapper as a Linux host would, in a linked worktree, with a bwrap stub that records its argv. */
function runOnLinux(
  network: 'allow' | 'local-only',
  bwrapOnPath: boolean,
  seed?: (worktree: string, root: string) => void
) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'orca-sandbox-')))
  roots.push(root)
  const bin = join(root, 'bin')
  const home = join(root, 'home')
  const repo = join(root, 'repo')
  const worktree = join(root, 'work tree')
  const argvFile = join(root, 'argv')
  for (const dir of [bin, home, repo]) {
    mkdirSync(dir)
  }
  const git = (...args: string[]): string =>
    execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test', ...args], {
      cwd: repo,
      encoding: 'utf8'
    }).trim()
  git('init', '-q')
  git('commit', '-q', '--allow-empty', '-m', 'init')
  git('worktree', 'add', '-q', '-b', 'agent', worktree)
  const gitDir = git('-C', worktree, 'rev-parse', '--absolute-git-dir')
  seed?.(worktree, root)
  for (const tool of ['git', 'find', 'dirname', 'mkdir', 'readlink']) {
    const real = execFileSync('/bin/sh', ['-c', `command -v ${tool}`], { encoding: 'utf8' }).trim()
    symlinkSync(real, join(bin, tool))
  }
  const stub = (name: string, body: string): void => {
    writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`)
    chmodSync(join(bin, name), 0o755)
  }
  stub('uname', 'echo Linux')
  if (bwrapOnPath) {
    stub('bwrap', `for a in "$@"; do printf '%s\\n' "$a"; done > '${argvFile}'`)
  }
  const command = buildAgentSandboxCommand({
    command: 'codex --yolo',
    agent: 'codex',
    network,
    worktreePath: worktree,
    bundledBwrap: join(root, 'missing-bwrap')
  })
  const result = spawnSync('/bin/sh', ['-c', command], {
    cwd: worktree,
    env: { PATH: bin, HOME: home, TMPDIR: join(root, 'tmp') },
    encoding: 'utf8'
  })
  const argv = bwrapOnPath ? readFileSync(argvFile, 'utf8').split('\n').slice(0, -1) : []
  return { result, argv, home, repo, worktree, gitDir, root }
}

const targetsOf = (argv: string[], flag: string): string[] =>
  argv.flatMap((arg, index) => (arg === flag ? [argv[index + 1]] : []))

describe.skipIf(process.platform === 'win32')('agent sandbox wrapper', () => {
  it('mounts the disk read-only and binds only the worktree, git dir, temp, cache and agent state writable', () => {
    const { argv, home, repo, worktree, root } = runOnLinux('allow', true)
    expect(argv.slice(0, 7)).toEqual([
      '--die-with-parent',
      '--ro-bind',
      '/',
      '/',
      '--dev-bind',
      '/dev',
      '/dev'
    ])
    expect(targetsOf(argv, '--bind-try')).toEqual([
      join(home, '.codex'),
      join(home, '.npm'),
      worktree,
      join(repo, '.git'),
      join(root, 'tmp'),
      '/tmp',
      join(home, '.cache')
    ])
    expect(argv.filter((arg) => arg === '--bind' || arg === '--unshare-net')).toEqual([])
    expect(argv.slice(-4)).toEqual(['--', '/bin/sh', '-c', 'codex --yolo'])
  })

  it('keeps git hooks, config and the worktree link read-only over the writable git dir', () => {
    const { argv, repo, worktree, gitDir } = runOnLinux('allow', true)
    expect(targetsOf(argv, '--ro-bind-try')).toEqual([
      join(repo, '.git', 'hooks'),
      join(repo, '.git', 'config'),
      join(gitDir, 'config.worktree'),
      join(worktree, '.git'),
      ...AGENT_SANDBOX_PROTECTED_FILES.filter((file) => !file.includes('/')).map((file) =>
        join(worktree, file)
      )
    ])
    // Later mounts win, so every read-only git path must come after the last writable bind.
    expect(argv.indexOf('--ro-bind-try')).toBeGreaterThan(argv.lastIndexOf('--bind-try'))
  })

  it('pins real config folders and nested repos in place and never binds a symlinked one writable', () => {
    const outside = (root: string): string => join(root, 'outside')
    const { argv, worktree, root } = runOnLinux('allow', true, (wt, base) => {
      mkdirSync(outside(base))
      mkdirSync(join(wt, '.vscode'))
      symlinkSync(outside(base), join(wt, '.claude'))
      mkdirSync(join(wt, 'pkg', 'sub', '.git'), { recursive: true })
      mkdirSync(join(wt, 'mod'))
      writeFileSync(join(wt, 'mod', '.git'), 'gitdir: ../modules/mod\n')
      mkdirSync(join(wt, 'modules', 'mod'), { recursive: true })
      mkdirSync(join(wt, 'node_modules', 'dep', '.git'), { recursive: true })
      symlinkSync(outside(base), join(wt, 'linked'))
      mkdirSync(join(outside(base), '.git'))
    })
    const sub = join(worktree, 'pkg', 'sub', '.git')
    const pins = targetsOf(argv, '--bind-try').slice(-2)
    expect(pins).toEqual([join(worktree, '.vscode'), sub])
    expect(targetsOf(argv, '--bind-try')).not.toContain(outside(root))
    const readOnly = targetsOf(argv, '--ro-bind-try')
    expect(readOnly).toEqual(
      expect.arrayContaining([
        join(sub, 'hooks'),
        join(sub, 'config'),
        join(worktree, 'mod', '.git'),
        join(worktree, 'modules', 'mod', 'hooks'),
        join(worktree, 'modules', 'mod', 'config')
      ])
    )
    expect(readOnly.filter((path) => path.includes('node_modules'))).toEqual([])
  })

  it('binds the resolved target of a symlinked config file or folder, which bwrap cannot mount through', () => {
    const { argv, worktree, root } = runOnLinux('allow', true, (wt, base) => {
      mkdirSync(join(base, 'shared', '.claude'), { recursive: true })
      writeFileSync(join(base, 'shared', '.mcp.json'), '{}')
      symlinkSync(join(base, 'shared', '.mcp.json'), join(wt, '.mcp.json'))
      symlinkSync('../shared/.claude', join(wt, '.claude'))
    })
    const readOnly = targetsOf(argv, '--ro-bind-try')
    expect(readOnly).toEqual(
      expect.arrayContaining([
        join(root, 'shared', '.mcp.json'),
        join(root, 'shared', '.claude', 'settings.json')
      ])
    )
    expect(readOnly).not.toContain(join(worktree, '.mcp.json'))
    expect(readOnly.filter((path) => path.startsWith(join(worktree, '.claude')))).toEqual([])
  })

  it('cuts the network for local-only', () => {
    expect(runOnLinux('local-only', true).argv).toContain('--unshare-net')
  })

  it('refuses to start the agent without bubblewrap', () => {
    const { result } = runOnLinux('allow', false)
    expect(result.status).toBe(126)
    expect(result.stderr).toContain('bubblewrap')
  })
})
