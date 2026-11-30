import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import type { ModelRelayAgent } from './model-relay-routes'

/** What one launch's relay token stands for; the host never sees the login behind it. */
export type ModelRelayLaunch = {
  agent: ModelRelayAgent
  /** The coordinator's account the launch uses now; null is the CLI's own sign-in here. */
  accountId: string | null
  /** The paired host it was issued to; null for a launch on the coordinator itself. */
  environmentId: string | null
  dispatchId: string | null
  /** The accounts a usage limit may move it to: any (an owner-tier host), or only these. */
  mayUseAccounts: 'any' | readonly string[]
  issuedAt: number
}

const TOKEN_PREFIX = 'orl_'

function digest(token: string): Buffer {
  return createHash('sha256').update(token).digest()
}

/**
 * Per-launch tokens, kept only as hashes. A token dies when its Dispatch settles or its host is
 * unjoined, and moves to another account (a usage limit) without the agent noticing.
 */
export class ModelRelayLaunchTokens {
  private readonly launches = new Map<string, ModelRelayLaunch>()

  issue(launch: Omit<ModelRelayLaunch, 'issuedAt'>, now: number = Date.now()): string {
    const token = `${TOKEN_PREFIX}${randomBytes(32).toString('base64url')}`
    this.launches.set(digest(token).toString('hex'), { ...launch, issuedAt: now })
    return token
  }

  /** The launch a presented token belongs to; null for anything else, compared in constant time. */
  resolve(token: string | null): ModelRelayLaunch | null {
    if (!token?.startsWith(TOKEN_PREFIX)) {
      return null
    }
    const presented = digest(token)
    for (const [key, launch] of this.launches) {
      if (timingSafeEqual(Buffer.from(key, 'hex'), presented)) {
        return launch
      }
    }
    return null
  }

  /** Moves every launch of `dispatchId` on `fromAccountId` to `toAccountId`; how many moved. */
  rebindDispatch(
    dispatchId: string,
    fromAccountId: string | null,
    toAccountId: string | null
  ): number {
    let moved = 0
    for (const [key, launch] of this.launches) {
      if (launch.dispatchId === dispatchId && launch.accountId === fromAccountId) {
        this.launches.set(key, { ...launch, accountId: toAccountId })
        moved += 1
      }
    }
    return moved
  }

  /** Moves the one launch behind `token` to another account. */
  rebind(token: string, toAccountId: string | null): boolean {
    const key = digest(token).toString('hex')
    const launch = this.launches.get(key)
    if (!launch) {
      return false
    }
    this.launches.set(key, { ...launch, accountId: toAccountId })
    return true
  }

  revokeDispatch(dispatchId: string): number {
    return this.revokeWhere((launch) => launch.dispatchId === dispatchId)
  }

  revokeEnvironment(environmentId: string): number {
    return this.revokeWhere((launch) => launch.environmentId === environmentId)
  }

  private revokeWhere(match: (launch: ModelRelayLaunch) => boolean): number {
    let revoked = 0
    for (const [key, launch] of this.launches) {
      if (match(launch)) {
        this.launches.delete(key)
        revoked += 1
      }
    }
    return revoked
  }
}

/** The relay token a host's agent presents: Claude sends it as its auth token (Bearer or
 *  x-api-key), Codex as the provider's bearer key. */
export function presentedRelayToken(
  headers: Readonly<Record<string, string | string[] | undefined>>
): string | null {
  const authorization = headers.authorization
  const bearer = typeof authorization === 'string' ? /^Bearer\s+(\S+)$/i.exec(authorization) : null
  if (bearer) {
    return bearer[1]
  }
  const apiKey = headers['x-api-key']
  return typeof apiKey === 'string' ? apiKey : null
}
