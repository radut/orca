import { BrowserError } from '../../browser-error'
import { getActiveRpcCaller } from '../../../runtime/rpc/callers/active-call'
import {
  isAgentRpcCaller,
  rpcCallerOperationKey,
  type RpcCallerIdentity
} from '../../../runtime/rpc/callers/rpc-caller-identity'

// Load here pages hold a desktop's sign-in, so each is reachable only by the person whose phone opened it.
const ownerByPageId = new Map<string, string>()

export function registerHandoffPage(browserPageId: string, owner: RpcCallerIdentity): void {
  ownerByPageId.set(browserPageId, rpcCallerOperationKey(owner))
}

export function forgetHandoffPage(browserPageId: string): void {
  ownerByPageId.delete(browserPageId)
}

/** False for a Load here page and anyone but its phone's person; no caller is this host's own code. */
export function handoffPageAllows(
  browserPageId: string | null | undefined,
  caller: RpcCallerIdentity | undefined = getActiveRpcCaller()
): boolean {
  const owner = browserPageId ? ownerByPageId.get(browserPageId) : undefined
  if (owner === undefined || caller === undefined) {
    return true
  }
  return !isAgentRpcCaller(caller) && rpcCallerOperationKey(caller) === owner
}

/** Answers as for a page that does not exist, so its id gives nothing away. */
export function assertHandoffPageAllows(
  browserPageId: string | null | undefined,
  caller?: RpcCallerIdentity
): void {
  if (!handoffPageAllows(browserPageId, caller ?? getActiveRpcCaller())) {
    throw new BrowserError('browser_tab_not_found', `Browser page ${browserPageId} was not found`)
  }
}

/** Any browser RPC that names a Load here page, from anyone but its phone's person. */
export function assertBrowserRpcHandoffAccess(
  method: string,
  params: unknown,
  caller: RpcCallerIdentity | undefined
): void {
  if (ownerByPageId.size === 0 || !method.startsWith('browser.') || !caller) {
    return
  }
  const page =
    typeof params === 'object' && params !== null && 'page' in params ? params.page : undefined
  if (typeof page === 'string') {
    assertHandoffPageAllows(page, caller)
  }
}
