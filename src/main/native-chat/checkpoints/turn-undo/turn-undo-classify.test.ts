import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { captureGitCheckpoint } from '../git/git-checkpoint-capture'
import { resolveCheckpointCommit } from '../git/git-checkpoint-repo-probe'
import { applyTurnUndo, classifyTurnUndo } from './turn-undo-classify'

let root = ''
afterEach(() => rmSync(root, { recursive: true, force: true }))

const git = (...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: root })

it('never removes a file the turn un-ignored and edited: no checkpoint holds its old bytes', async () => {
  root = mkdtempSync(path.join(tmpdir(), 'turn-undo-'))
  const target = { cwd: root, wslDistro: null }
  git('init', '-q')
  writeFileSync(path.join(root, '.gitignore'), 'notes.txt\n')
  writeFileSync(path.join(root, 'notes.txt'), 'mine\n')
  git('commit', '-qm', 'base', '--allow-empty')
  await captureGitCheckpoint(target, 'refs/orca/checkpoints/test/before')
  writeFileSync(path.join(root, '.gitignore'), '')
  writeFileSync(path.join(root, 'notes.txt'), 'mine\nagent\n')
  await captureGitCheckpoint(target, 'refs/orca/checkpoints/test/after')
  const planned = await classifyTurnUndo({
    target,
    beforeCommit: (await resolveCheckpointCommit(target, 'refs/orca/checkpoints/test/before'))!,
    afterCommit: (await resolveCheckpointCommit(target, 'refs/orca/checkpoints/test/after'))!,
    // Records alone must refuse the removal, whatever the ignore-rule clock says.
    beforeCapturedAt: 0,
    mode: 'undo',
    files: [{ path: 'notes.txt' }]
  })
  expect(await applyTurnUndo(planned.units)).toEqual([
    { path: 'notes.txt', skipped: 'maybe-existed' }
  ])
  expect(readFileSync(path.join(root, 'notes.txt'), 'utf8')).toBe('mine\nagent\n')
})
