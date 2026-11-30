import { runProcess, spawnProcess } from '@orca/process-host'
import { mkdir, mkdtemp, rename, rm, stat, writeFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { dirname, join } from 'node:path'
import { createGunzip } from 'node:zlib'
import { refuse } from './model-relay-access'
import { basicAuthorization, type ForgeCredential } from './model-relay-git-credentials'

/** Mirrors never grow past this; a push beyond it is refused with that reason. */
const MIRROR_CAP_MB = Number(process.env.ORCA_MODEL_RELAY_GIT_MAX_MB ?? 4096)

export type MirrorPush = {
  forge: string
  repo: string
  phase: 'refs' | 'rpc'
  /** The launch's grant: its git namespace in the mirror, so it sees only its own refs. */
  namespace: string
  branch: string
  /** The repository's protected branches, fetched as the push's base so it stays thin. */
  baseBranches: readonly string[]
  /** Whether a grant still has a live launch; namespaces of ended ones are pruned. */
  grantLive: (grantId: string) => boolean
}

/** git with the forge's login in its env (never its arguments), no prompts, no user config. */
function git(
  args: string[],
  options: {
    credential?: ForgeCredential
    env?: Record<string, string>
    config?: [string, string][]
    input?: NodeJS.ReadableStream
  } = {}
): Promise<{ code: number; stdout: Buffer; stderr: string }> {
  const config: [string, string][] = [...(options.config ?? [])]
  if (options.credential) {
    config.push(['http.extraHeader', `Authorization: ${basicAuthorization(options.credential)}`])
  }
  const env: Record<string, string> = {
    PATH: process.env.PATH ?? '/usr/bin:/bin',
    HOME: process.env.HOME ?? '/',
    GIT_TERMINAL_PROMPT: '0',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_COUNT: String(config.length),
    ...options.env
  }
  config.forEach(([key, value], index) => {
    env[`GIT_CONFIG_KEY_${index}`] = key
    env[`GIT_CONFIG_VALUE_${index}`] = value
  })
  return new Promise((resolve) => {
    const child = spawnProcess({ program: 'git', args, env, stdio: 'pipe' })
    const out: Buffer[] = []
    let err = ''
    child.stdout.on('data', (chunk: Buffer) => out.push(chunk))
    child.stderr.on('data', (chunk: Buffer) => {
      err += chunk.toString('utf8')
    })
    child.on('error', () => resolve({ code: -1, stdout: Buffer.alloc(0), stderr: '' }))
    child.stdin.on('error', () => undefined)
    child.on('close', (code) =>
      resolve({ code: code ?? -1, stdout: Buffer.concat(out), stderr: err })
    )
    if (options.input) {
      options.input.pipe(child.stdin)
    } else {
      child.stdin.end()
    }
  })
}

// Every ref but the launch's own branch is refused; deletes and non-fast-forwards by config.
const PRE_RECEIVE = `#!/bin/sh
while read -r old new ref; do
  if [ "$ref" != "$ORCA_RELAY_ALLOWED_REF" ]; then
    echo "relay: this worker may push only $ORCA_RELAY_ALLOWED_REF" >&2
    exit 1
  fi
done
`

/** The coordinator's bare copy of one repository, made whole in a temporary place and moved into
 *  position, so no push ever meets it without its hook and settings. */
export async function ensureMirror(root: string, forge: string, repo: string): Promise<string> {
  const mirror = join(root, forge.toLowerCase(), `${repo.toLowerCase()}.git`)
  const ready = await stat(join(mirror, 'relay-hooks', 'pre-receive')).then(
    () => true,
    () => false
  )
  if (ready) {
    return mirror
  }
  await mkdir(dirname(mirror), { recursive: true, mode: 0o700 })
  const staging = await mkdtemp(`${mirror}.init-`)
  await git(['init', '--bare', '--quiet', staging])
  for (const [key, value] of [
    ['receive.denyNonFastForwards', 'true'],
    ['receive.denyDeletes', 'true'],
    ['core.hooksPath', join(mirror, 'relay-hooks')],
    ['gc.auto', '256']
  ]) {
    await git(['-C', staging, 'config', key, value])
  }
  await mkdir(join(staging, 'relay-hooks'), { mode: 0o700 })
  await writeFile(join(staging, 'relay-hooks', 'pre-receive'), PRE_RECEIVE, { mode: 0o700 })
  await rename(staging, mirror).catch(() => rm(staging, { recursive: true, force: true }))
  return mirror
}

function pktLine(text: string): string {
  return `${(text.length + 4).toString(16).padStart(4, '0')}${text}`
}

/** Only this launch's namespace is visible to it: no other worker's branch names or commits. */
function onlyOwnRefs(namespace: string): [string, string][] {
  return [
    ['receive.hideRefs', '^refs/namespaces/'],
    ['receive.hideRefs', `!^refs/namespaces/${namespace}/`]
  ]
}

const SIZE_CHECK_MS = 60_000
let measured: { at: number; tooLarge: boolean } | null = null

/** Measured at most once a minute: `du` over every mirror is not something to run per push. */
async function mirrorTooLarge(root: string): Promise<boolean> {
  if (measured && Date.now() - measured.at < SIZE_CHECK_MS) {
    return measured.tooLarge
  }
  const result = await runProcess({ program: 'du', args: ['-sk', root], timeoutMs: 30_000 }).catch(
    () => null
  )
  const tooLarge = Number(result?.stdout.split(/\s/)[0] ?? 0) / 1024 > MIRROR_CAP_MB
  measured = { at: Date.now(), tooLarge }
  return tooLarge
}

/** Drops the namespaces of grants with no live launch, then lets git pack what is left. */
async function prune(mirror: string, grantLive: (grantId: string) => boolean): Promise<void> {
  const refs = await git(['-C', mirror, 'for-each-ref', '--format=%(refname)', 'refs/namespaces/'])
  for (const ref of refs.stdout.toString('utf8').split('\n').filter(Boolean)) {
    const namespace = ref.split('/')[2]
    if (namespace && !grantLive(namespace)) {
      await git(['-C', mirror, 'update-ref', '-d', ref])
    }
  }
  await git(['-C', mirror, 'gc', '--auto', '--quiet'])
}

/** The branch and its base as the forge has them now, inside the launch's namespace. */
async function syncFromForge(
  mirror: string,
  push: MirrorPush,
  credential: ForgeCredential
): Promise<void> {
  const forgeUrl = `https://${push.forge}/${push.repo}.git`
  const own = `refs/namespaces/${push.namespace}/refs/heads/`
  const specs = [push.branch, ...push.baseBranches].map(
    (branch) => `+refs/heads/${branch}:${own}${branch}`
  )
  // One spec at a time: a branch the forge does not have yet must not fail the others.
  for (const spec of specs) {
    await git(['-C', mirror, 'fetch', '--quiet', '--no-tags', forgeUrl, spec], { credential })
  }
}

/** A push: checked in the coordinator's mirror, then sent to the forge without force. */
export async function pushThroughMirror(
  push: MirrorPush,
  req: IncomingMessage,
  res: ServerResponse,
  credential: ForgeCredential,
  mirrorRoot: string
): Promise<void> {
  const mirror = await ensureMirror(mirrorRoot, push.forge, push.repo)
  const env = { GIT_NAMESPACE: push.namespace }
  const config = onlyOwnRefs(push.namespace)
  if (push.phase === 'refs') {
    await syncFromForge(mirror, push, credential)
    const advert = await git(['receive-pack', '--stateless-rpc', '--advertise-refs', mirror], {
      env,
      config
    })
    if (advert.code !== 0) {
      refuse(res, 502, 'The relay could not prepare the push.')
      return
    }
    res.writeHead(200, {
      'content-type': 'application/x-git-receive-pack-advertisement',
      'cache-control': 'no-cache'
    })
    res.end(
      Buffer.concat([Buffer.from(`${pktLine('# service=git-receive-pack\n')}0000`), advert.stdout])
    )
    return
  }
  if (await mirrorTooLarge(mirrorRoot)) {
    refuse(res, 507, 'The coordinator has no room for this push now.')
    return
  }
  const ref = `refs/heads/${push.branch}`
  const body = req.headers['content-encoding'] === 'gzip' ? req.pipe(createGunzip()) : req
  const received = await git(['receive-pack', '--stateless-rpc', mirror], {
    env: { ...env, ORCA_RELAY_ALLOWED_REF: ref },
    config,
    input: body
  })
  if (received.code === 0 && received.stdout.includes(Buffer.from(`ok ${ref}`))) {
    const own = `refs/namespaces/${push.namespace}/${ref}`
    const forgeUrl = `https://${push.forge}/${push.repo}.git`
    const pushed = await git(
      ['-C', mirror, 'push', '--quiet', '--no-verify', forgeUrl, `${own}:${ref}`],
      {
        credential
      }
    )
    if (pushed.code !== 0) {
      // Back to what the forge has, so a retry starts from the truth; the forge says why.
      await syncFromForge(mirror, { ...push, baseBranches: [] }, credential)
      const reason = pushed.stderr.split('\n').find((line) => /rejected|error|denied/i.test(line))
      refuse(res, 502, `The forge did not take the push: ${reason?.trim() ?? 'unknown reason'}`)
      return
    }
  }
  res.writeHead(200, {
    'content-type': 'application/x-git-receive-pack-result',
    'cache-control': 'no-cache'
  })
  res.end(received.stdout)
  void prune(mirror, push.grantLive).catch(() => undefined)
}
