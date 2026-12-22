import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseWindowsCommandLine } from '@orca/process-host/windows-command-line'
import {
  installServeService,
  readServeServiceStatus,
  uninstallServeService,
  type ServeServiceDeps
} from './serve-service'

const HOME = 'C:\\Users\\Ada Lovelace'
const SCHTASKS = 'C:\\Windows\\System32\\schtasks.exe'

describe('serve service on Windows (Task Scheduler)', () => {
  let root: string
  let calls: string[][]
  let deps: ServeServiceDeps

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'orca-serve-win-'))
    // The default profile is read from the host's APPDATA.
    vi.stubEnv('APPDATA', root)
    calls = []
    deps = {
      platform: 'win32',
      env: {
        USERNAME: 'ada',
        USERDOMAIN: 'LAB',
        SystemRoot: 'C:\\Windows',
        ORCA_USER_DATA_PATH: join(root, 'orca')
      },
      homeDir: HOME,
      uid: 0,
      run: async (program, args) => {
        calls.push([program, ...args])
        return { code: 0, out: '"\\orca-serve-ada","N/A","Running"\r\n' }
      }
    }
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    rmSync(root, { recursive: true, force: true })
  })

  it('renders a hidden per-user logon task that runs serve without --supervise', async () => {
    mkdirSync(join(root, 'Orca App'))
    const exe = join(root, 'Orca App', 'orca.exe')
    writeFileSync(exe, '')
    const result = await installServeService(
      { command: exe, port: '6768', bind: '127.0.0.1', allowPublic: true, dryRun: true },
      deps
    )

    expect(result).toMatchObject({
      manager: 'taskscheduler',
      name: 'orca-serve-ada',
      unitPath: `${HOME}\\AppData\\Local\\Orca\\serve-service\\orca-serve-ada.xml`
    })
    const content = String(result.content)
    expect(content).toContain('<UserId>LAB\\ada</UserId>\n    </LogonTrigger>')
    expect(content).toContain('<LogonType>InteractiveToken</LogonType>')
    expect(content).toContain('<Command>C:\\Windows\\System32\\conhost.exe</Command>')
    expect(content).toContain('<Interval>PT1M</Interval>\n      <Count>5</Count>')
    const args = /<Arguments>(.*)<\/Arguments>/.exec(content)?.[1].replace(/&quot;/g, '"') ?? ''
    expect(args.startsWith('--headless ')).toBe(true)
    expect(parseWindowsCommandLine(args)).toEqual([
      '--headless',
      exe,
      'serve',
      '--no-pairing',
      '--port',
      '6768',
      '--bind',
      '127.0.0.1',
      '--allow-public'
    ])
    expect(calls).toEqual([])
  })

  it('scopes a local account to the computer, not WORKGROUP', async () => {
    deps.env = { ...deps.env, USERDOMAIN: 'WORKGROUP', COMPUTERNAME: 'BUILD-PC' }
    const exe = join(root, 'orca.exe')
    writeFileSync(exe, '')
    const result = await installServeService({ command: exe, dryRun: true }, deps)

    expect(result).toMatchObject({ name: 'orca-serve-ada' })
    expect(String(result.content)).toContain('<UserId>BUILD-PC\\ada</UserId>')
  })

  it('refuses a non-default profile, which a task cannot pin', async () => {
    const exe = join(root, 'orca.exe')
    writeFileSync(exe, '')
    await expect(
      installServeService(
        { command: exe, dryRun: true },
        { ...deps, env: { ...deps.env, ORCA_USER_DATA_PATH: join(root, 'other') } }
      )
    ).rejects.toMatchObject({ code: 'unsupported_platform' })
  })

  it('queries and deletes the task through absolute schtasks.exe', async () => {
    const status = await readServeServiceStatus(deps)
    expect(status).toMatchObject({ verdict: 'live', detail: 'Running', installed: false })

    const removed = await uninstallServeService(deps)
    expect(removed).toMatchObject({ removed: false, manager: 'taskscheduler' })
    expect(calls).toEqual([
      [SCHTASKS, '/Query', '/TN', 'orca-serve-ada', '/FO', 'CSV', '/NH'],
      [SCHTASKS, '/End', '/TN', 'orca-serve-ada'],
      [SCHTASKS, '/Delete', '/TN', 'orca-serve-ada', '/F']
    ])
  })

  it('does not guess a verdict from a localized status', async () => {
    const status = await readServeServiceStatus({
      ...deps,
      run: async () => ({ code: 0, out: '"\\orca-serve-ada","N/A","Wird ausgeführt"\r\n' })
    })
    expect(status).toMatchObject({ verdict: 'unverifiable', detail: 'Wird ausgeführt' })
  })
})
