import type { z } from 'zod'
import {
  BROWSER_CLIENT_COOKIE_HANDOFF_HOST_TIMEOUT_MS,
  BROWSER_CLIENT_COOKIE_HANDOFF_METHOD
} from '../../../../shared/browser/client-hosting/browser-client-automation-protocol'
import type { BrowserTabCreateParams } from '../../../../shared/rpc-contract/browser/browser-tab-create-params'
import { withTimeout } from '../../../../shared/concurrency/promise-timeout-fallback'
import { BrowserError } from '../../../browser/browser-error'
import type { OrcaRuntimeService } from '../../orca-runtime'
import type { RpcContext } from '../../rpc/core'
import { isAgentRpcCaller } from '../../rpc/callers/rpc-caller-identity'
import { getBrowserHostLeaseRegistry } from '../../browser-host/leases/browser-host-lease-registry-instance'
import { registerHandoffPage } from '../../../browser/cookies/handoff/browser-handoff-page-access'
import { BROWSER_CLIENT_PAGE_LOAD_ON_HOST_RUNTIME_CAPABILITY } from '../../../../shared/browser/runtime/browser-runtime-capabilities'
import type { RuntimeBrowserClientPage } from './runtime-browser-page-registry'

type LoadOnHostRuntime = Parameters<typeof getBrowserHostLeaseRegistry>[0] &
  Pick<
    OrcaRuntimeService,
    | 'clientPageInWorkspace'
    | 'browserTabCreate'
    | 'browserCookieImport'
    | 'browserGoto'
    | 'getStatus'
  >

type TabCreateCaller = NonNullable<Parameters<OrcaRuntimeService['browserTabCreate']>[1]>

/** A phone's Load here: the desktop-drawn page's URL in this host's own browser, in a jar of its own
 *  signed in with that desktop's cookies for the URL's origin. The desktop's tab is left as it is. */
export async function loadClientPageOnHost(
  runtime: LoadOnHostRuntime,
  params: z.infer<typeof BrowserTabCreateParams> & { cookiesFromPage: string },
  caller: TabCreateCaller,
  context: Pick<RpcContext, 'caller' | 'callerScope' | 'clientKind' | 'pairedDeviceId'>
): Promise<{ browserPageId: string; cookiesCopied: number | null }> {
  // Only the paired phone's person may move a desktop's sign-in, never an agent or another client.
  const owner = context.caller
  if (context.callerScope?.kind !== 'mobile' || !owner || isAgentRpcCaller(owner)) {
    throw new BrowserError('forbidden', 'Only the paired phone can load this page here.')
  }
  // An engine that can't keep the page to itself would put the sign-in in a shared profile.
  if (
    !runtime.getStatus().capabilities?.includes(BROWSER_CLIENT_PAGE_LOAD_ON_HOST_RUNTIME_CAPABILITY)
  ) {
    throw new BrowserError(
      'browser_command_unavailable',
      "This host's browser can't keep a page to you alone."
    )
  }
  const { cookiesFromPage, ...create } = params
  const page = create.worktree
    ? await runtime.clientPageInWorkspace(cookiesFromPage, create.worktree)
    : null
  if (!page || !create.worktree || !create.url) {
    throw new BrowserError('browser_tab_not_found', 'This page is no longer open.')
  }
  if (!sameOrigin(create.url, page.url)) {
    throw new BrowserError('invalid_argument', 'This page is no longer showing that address.')
  }
  const url = create.url
  const cookies = await readClientPageOriginCookies(runtime, page, url)
  // Its own in-memory jar, never a profile agents share. Blank first, so the first request carries the cookies.
  const { profileId: _sharedProfile, ...isolated } = create
  // Hidden from everyone else from its first moment, under the id the phone chose.
  if (create.page) {
    registerHandoffPage(create.page, owner)
  }
  const created = await runtime.browserTabCreate(
    { ...isolated, url: 'about:blank', placement: { kind: 'server' }, isolatedSession: true },
    caller
  )
  registerHandoffPage(created.browserPageId, owner)
  const target = { worktree: create.worktree, page: created.browserPageId }
  let cookiesCopied: number | null = null
  if (cookies) {
    try {
      cookiesCopied = (await runtime.browserCookieImport({ ...target, url, cookies })).copied
    } catch {
      // The page still opens, signed out.
    }
  }
  const remote = { pairedDeviceId: context.pairedDeviceId, clientKind: context.clientKind }
  // The phone streams the load; the reply only names the page.
  void runtime.browserGoto({ ...target, url }, remote).catch(() => {})
  return { browserPageId: created.browserPageId, cookiesCopied }
}

async function readClientPageOriginCookies(
  runtime: LoadOnHostRuntime,
  page: RuntimeBrowserClientPage,
  url: string
): Promise<unknown[] | null> {
  const leases = getBrowserHostLeaseRegistry(runtime)
  try {
    const issued = leases.issueClientPageCommand(
      {
        authorityRuntimeId: leases.authorityRuntimeId,
        authorityEpoch: leases.authorityEpoch,
        browserPageId: page.browserPageId,
        browserHostClientId: page.placement.browserHostClientId,
        browserHostGeneration: page.placement.browserHostGeneration,
        pageHostGeneration: page.placement.pageHostGeneration
      },
      {
        type: 'automation',
        method: BROWSER_CLIENT_COOKIE_HANDOFF_METHOD,
        params: { url },
        agent: false,
        stagedResults: true
      }
    )
    // The desktop gives up sooner on its own, so a late answer never comes.
    const result = await withTimeout(
      issued.result,
      BROWSER_CLIENT_COOKIE_HANDOFF_HOST_TIMEOUT_MS,
      null
    )
    const value: unknown = result?.status === 'completed' ? result.value : null
    const cookies =
      typeof value === 'object' && value !== null && 'cookies' in value ? value.cookies : null
    return Array.isArray(cookies) ? cookies : null
  } catch {
    // An older or busy desktop: the page opens here without its sign-in.
    return null
  }
}

function sameOrigin(a: string, b: string): boolean {
  try {
    const left = new URL(a)
    return /^https?:$/.test(left.protocol) && left.origin === new URL(b).origin
  } catch {
    return false
  }
}
