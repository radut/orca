import { spawn } from 'node:child_process'
import { mkdir, stat, writeFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { join } from 'node:path'
import { pipeline } from 'node:stream'
import { createGunzip } from 'node:zlib'
import { refuse } from './model-relay-access'
import {
  basicAuthorization,
  forgeCredential,
  type ForgeCredential
} from './model-relay-git-credentials'
import type { ModelRelayLaunch } from './model-relay-launch-tokens'

/** Forges whose repositories the relay serves; anything else is refused. */
const FORGES = new Set(['github.com', 'gitlab.com'])
const SEGMENT = /^[A-Za-z0-9_.-]{1,100}$/
const BRANCH = /^(?!.*\.\.)(?!.*\/\/)(?!\/)(?!.*\/$)[A-Za-z0-9._/-]{1,200}$/

type GitCall = {
  forge: string
  /** owner/repo (GitLab: group/subgroup/repo), without .git. */
  repo: string
  service: 'git-upload-pack' | 'git-receive-pack'
  /** The discovery GET, or the service POST. */
  phase: 'refs' | 'rpc'
}

/** `/git/<forge>/<owner>/<repo>[.git]/(info/refs?service=…|git-upload-pack|git-receive-pack)`;
 *  null for anything else, LFS included (refused for hosts in v1). */
export function parseGitCall(method: string, url: string): GitCall | null {
  const [path, query = ''] = url.split('?')
  const parts = path.split('/').slice(2)
  const forge = parts.shift() ?? ''
  if (!FORGES.has(forge)) {
    return null
  }
  const tail = parts.slice(-2).join('/')
  const isRefs = tail === 'info/refs'
  const last = parts.at(-1) ?? ''
  const repoParts = parts.slice(0, isRefs ? -2 : -1)
  if (
    repoParts.length < 2 ||
    repoParts.length > 6 ||
    !repoParts.every((p) => SEGMENT.test(p) && p !== '.' && p !== '..')
  ) {
    return null
  }
  const repo = repoParts.join('/').replace(/\.git$/, '')
  if (isRefs && method === 'GET') {
    const service = new URLSearchParams(query).get('service')
    return service === 'git-upload-pack' || service === 'git-receive-pack'
      ? { forge, repo, service, phase: 'refs' }
      : null
  }
  if (method === 'POST' && (last === 'git-upload-pack' || last === 'git-receive-pack')) {
    return { forge, repo, service: last, phase: 'rpc' }
  }
  return null
}

const FORWARDED = ['content-type', 'accept', 'git-protocol', 'content-encoding', 'user-agent']

/** Fetches pass through to the forge on the coordinator's own login. */
function fetchPassthrough(
  call: GitCall,
  req: IncomingMessage,
  res: ServerResponse,
  credential: ForgeCredential
): void {
  const headers: Record<string, string> = { authorization: basicAuthorization(credential) }
  for (const name of FORWARDED) {
    const value = req.headers[name]
    if (typeof value === 'string') {
      headers[name] = value
    }
  }
  const suffix = call.phase === 'refs' ? `info/refs?service=${call.service}` : call.service
  const upstream = httpsRequest(
    { host: call.forge, path: `/${call.repo}.git/${suffix}`, method: req.method, headers },
    (answer) => {
      res.writeHead(answer.statusCode ?? 502, {
        'content-type': answer.headers['content-type'] ?? 'application/octet-stream',
        'cache-control': 'no-cache'
      })
      pipeline(answer, res, () => {})
    }
  )
  upstream.on('error', () => refuse(res, 502, 'The relay could not reach the forge.'))
  res.on('close', () => {
    if (!res.writableFinished) {
      upstream.destroy()
    }
  })
  pipeline(req, upstream, () => {})
}

/** git with the forge's login in its env (never its arguments), no prompts, no user config. */
function git(
  args: string[],
  options: {
    credential?: ForgeCredential
    env?: Record<string, string>
    input?: NodeJS.ReadableStream
  }
): Promise<{ code: number; stdout: Buffer }> {
  const env: Record<string, string> = {
    PATH: process.env.PATH ?? '/usr/bin:/bin',
    HOME: process.env.HOME ?? '/',
    GIT_TERMINAL_PROMPT: '0',
    GIT_CONFIG_NOSYSTEM: '1',
    ...options.env
  }
  if (options.credential) {
    env.GIT_CONFIG_COUNT = '1'
    env.GIT_CONFIG_KEY_0 = 'http.extraHeader'
    env.GIT_CONFIG_VALUE_0 = `Authorization: ${basicAuthorization(options.credential)}`
  }
  return new Promise((resolve) => {
    const child = spawn('git', args, { env, stdio: ['pipe', 'pipe', 'ignore'] })
    const chunks: Buffer[] = []
    child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk))
    child.on('error', () => resolve({ code: -1, stdout: Buffer.alloc(0) }))
    child.on('close', (code) => resolve({ code: code ?? -1, stdout: Buffer.concat(chunks) }))
    if (options.input) {
      options.input.pipe(child.stdin)
    } else {
      child.stdin.end()
    }
  })
}

// Refuses every ref but the launch's own branch; deletes and non-fast-forwards are refused by config.
const PRE_RECEIVE = `#!/bin/sh
while read -r old new ref; do
  if [ "$ref" != "$ORCA_RELAY_ALLOWED_REF" ]; then
    echo "relay: this worker may push only $ORCA_RELAY_ALLOWED_REF" >&2
    exit 1
  fi
done
`

/** The coordinator's bare copy of one repository, where a worker's push is checked before the forge. */
export async function ensureMirror(root: string, call: GitCall): Promise<string> {
  const mirror = join(root, call.forge, `${call.repo}.git`)
  const exists = await stat(join(mirror, 'HEAD')).then(
    () => true,
    () => false
  )
  if (!exists) {
    await mkdir(mirror, { recursive: true, mode: 0o700 })
    await git(['init', '--bare', '--quiet', mirror], {})
    for (const [key, value] of [
      ['receive.denyNonFastForwards', 'true'],
      ['receive.denyDeletes', 'true'],
      ['receive.denyCurrentBranch', 'refuse'],
      ['core.hooksPath', join(mirror, 'relay-hooks')]
    ]) {
      await git(['-C', mirror, 'config', key, value], {})
    }
    await mkdir(join(mirror, 'relay-hooks'), { recursive: true, mode: 0o700 })
    await writeFile(join(mirror, 'relay-hooks', 'pre-receive'), PRE_RECEIVE, { mode: 0o700 })
  }
  return mirror
}

function pktLine(text: string): string {
  return `${(text.length + 4).toString(16).padStart(4, '0')}${text}`
}

/** A push: checked in the coordinator's mirror, then sent to the forge without force. */
async function pushThroughMirror(
  call: GitCall,
  req: IncomingMessage,
  res: ServerResponse,
  credential: ForgeCredential,
  branch: string,
  mirrorRoot: string
): Promise<void> {
  const mirror = await ensureMirror(mirrorRoot, call)
  const ref = `refs/heads/${branch}`
  const forgeUrl = `https://${call.forge}/${call.repo}.git`
  if (call.phase === 'refs') {
    // The branch as the forge has it now, so the fast-forward check runs against the real tip.
    await git(['-C', mirror, 'fetch', '--quiet', '--no-tags', forgeUrl, `+${ref}:${ref}`], {
      credential
    })
    const advert = await git(['receive-pack', '--stateless-rpc', '--advertise-refs', mirror], {})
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
  const body = req.headers['content-encoding'] === 'gzip' ? req.pipe(createGunzip()) : req
  const received = await git(['receive-pack', '--stateless-rpc', mirror], {
    env: { ORCA_RELAY_ALLOWED_REF: ref },
    input: body
  })
  const accepted = received.code === 0 && received.stdout.includes(Buffer.from(`ok ${ref}`))
  if (accepted) {
    const pushed = await git(
      ['-C', mirror, 'push', '--quiet', '--no-verify', forgeUrl, `${ref}:${ref}`],
      {
        credential
      }
    )
    if (pushed.code !== 0) {
      refuse(res, 502, 'The forge did not take the push; fetch and try again.')
      return
    }
  }
  res.writeHead(200, {
    'content-type': 'application/x-git-receive-pack-result',
    'cache-control': 'no-cache'
  })
  res.end(received.stdout)
}

/** `/git/…` for one launch: fetches pass through, pushes go through the coordinator's mirror and only
 *  to the launch's own branch; a launch with no bound branch pushes nothing. */
export async function relayGit(
  launch: ModelRelayLaunch,
  req: IncomingMessage,
  res: ServerResponse,
  mirrorRoot: string
): Promise<void> {
  const call = parseGitCall(req.method ?? 'GET', req.url ?? '')
  if (!call) {
    refuse(res, 403, 'The relay does not carry this git call.')
    return
  }
  const credential = await forgeCredential(call.forge)
  if (!credential) {
    refuse(res, 503, `The coordinator has no git login for ${call.forge}.`)
    return
  }
  if (call.service === 'git-upload-pack') {
    fetchPassthrough(call, req, res, credential)
    return
  }
  if (!launch.branch || !BRANCH.test(launch.branch)) {
    refuse(res, 403, 'This worker has no branch it may push.')
    return
  }
  await pushThroughMirror(call, req, res, credential, launch.branch, mirrorRoot)
}
