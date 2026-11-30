import { spawn } from 'node:child_process'

/** The coordinator's own git login for a forge, as its git credential helper keeps it. */
export type ForgeCredential = { username: string; password: string }

const CACHE_MS = 5 * 60_000
const FILL_TIMEOUT_MS = 15_000
const cache = new Map<string, { credential: ForgeCredential; at: number }>()

/** Asks this computer's own git (`git credential fill`) for the forge's login; never prompts,
 *  never logs it. Null when git has none for that host. */
export async function forgeCredential(host: string): Promise<ForgeCredential | null> {
  const cached = cache.get(host)
  if (cached && Date.now() - cached.at < CACHE_MS) {
    return cached.credential
  }
  const output = await new Promise<string | null>((resolve) => {
    const child = spawn('git', ['credential', 'fill'], {
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' },
      stdio: ['pipe', 'pipe', 'ignore']
    })
    let text = ''
    const timer = setTimeout(() => child.kill(), FILL_TIMEOUT_MS)
    child.stdout.on('data', (chunk: Buffer) => {
      text += chunk.toString('utf8')
    })
    child.on('error', () => resolve(null))
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve(code === 0 ? text : null)
    })
    child.stdin.end(`protocol=https\nhost=${host}\n\n`)
  })
  const fields = new Map<string, string>()
  for (const line of (output ?? '').split('\n')) {
    const split = line.indexOf('=')
    if (split > 0) {
      fields.set(line.slice(0, split), line.slice(split + 1))
    }
  }
  const username = fields.get('username')
  const password = fields.get('password')
  if (!username || !password) {
    return null
  }
  const credential = { username, password }
  cache.set(host, { credential, at: Date.now() })
  return credential
}

export function basicAuthorization(credential: ForgeCredential): string {
  return `Basic ${Buffer.from(`${credential.username}:${credential.password}`).toString('base64')}`
}
