import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { adoptedSourceFolder } from './adopted-source-folder'
import { resolveAdoptedTranscriptFolder } from './adopted-transcript-source'

const tempDirs: string[] = []

async function makeFolders(): Promise<{ workspace: string; scratch: string; root: string }> {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'adopted-source-')))
  tempDirs.push(root)
  const workspace = join(root, 'acme-web')
  const scratch = join(root, 'scratch')
  await mkdir(workspace)
  await mkdir(scratch)
  return { workspace, scratch, root }
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe('resolveAdoptedTranscriptFolder', () => {
  it('adopts a Copilot session last resumed in the workspace after starting elsewhere', async () => {
    const { workspace, scratch, root } = await makeFolders()
    const sessionDir = join(root, 'session-state', 'copilot-session-1')
    await mkdir(sessionDir, { recursive: true })
    const filePath = join(sessionDir, 'events.jsonl')
    await writeFile(
      filePath,
      [
        {
          type: 'session.start',
          data: { sessionId: 'copilot-session-1', context: { cwd: scratch } }
        },
        { type: 'user.message', data: { content: 'hello' } },
        { type: 'session.resume', data: { eventCount: 2, context: { cwd: workspace } } }
      ]
        .map((record) => `${JSON.stringify(record)}\n`)
        .join('')
    )

    await expect(
      resolveAdoptedTranscriptFolder({
        agent: 'copilot',
        filePath,
        source: { providerSessionId: 'copilot-session-1', workspaceCwd: workspace }
      })
    ).resolves.toBe(workspace)
  })
})

describe('adoptedSourceFolder', () => {
  it('adopts a recorded folder spelled through a link to the workspace', async () => {
    const { workspace, root } = await makeFolders()
    const linked = join(root, 'acme-link')
    await symlink(workspace, linked, 'junction')

    await expect(adoptedSourceFolder(workspace, linked)).resolves.toBe(workspace)
  })
})
