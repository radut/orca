import { spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildAgentSandboxCommand } from './agent-sandbox-launch'

const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})

/** Runs the wrapper as a Linux host would, with a bwrap stub that records the argv it gets. */
function runOnLinux(network: 'allow' | 'local-only', bwrapOnPath: boolean) {
  const root = mkdtempSync(join(tmpdir(), 'orca-sandbox-'))
  roots.push(root)
  const bin = join(root, 'bin')
  const home = join(root, 'home')
  const worktree = join(root, 'work tree')
  const argvFile = join(root, 'argv')
  for (const dir of [bin, home, worktree]) {
    mkdirSync(dir)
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
  return { result, argv, home, worktree, root }
}

describe.skipIf(process.platform === 'win32')('agent sandbox wrapper', () => {
  it('mounts the disk read-only and binds only the worktree, temp, cache and agent state writable', () => {
    const { argv, home, worktree, root } = runOnLinux('allow', true)
    expect(argv.slice(0, 7)).toEqual([
      '--die-with-parent',
      '--ro-bind',
      '/',
      '/',
      '--dev-bind',
      '/dev',
      '/dev'
    ])
    const writable = argv.flatMap((arg, index) => (arg === '--bind-try' ? [argv[index + 1]] : []))
    expect(writable).toEqual([
      join(home, '.codex'),
      join(home, '.npm'),
      worktree,
      join(root, 'tmp'),
      '/tmp',
      join(home, '.cache')
    ])
    expect(argv.filter((arg) => arg === '--bind' || arg === '--unshare-net')).toEqual([])
    expect(argv.slice(-4)).toEqual(['--', '/bin/sh', '-c', 'codex --yolo'])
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
