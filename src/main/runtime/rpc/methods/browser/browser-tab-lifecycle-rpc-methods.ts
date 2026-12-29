import { notShared, type RpcContext } from '../../core'
import { isHostOwnPhone } from '../../callers/host-own-phone'
import { isAgentRpcCaller } from '../../callers/rpc-caller-identity'
import { isBrowserEngineSidecarLaunch } from '../../callers/browser-engine-sidecar-launch'
import { BrowserError } from '../../../../browser/browser-error'
import { forgetHandoffPage } from '../../../../browser/cookies/handoff/browser-handoff-page-access'
import { defineLayoutWriteMethod } from '../../layout-write-method'
import { selectsInList } from '../../../../bots/team-share/teammate-rules'
import { loadClientPageOnHost } from '../../../browser/client-pages/client-page-load-on-host'
import { TabClose } from '../../../../../shared/rpc-contract/browser/browser-params'
import {
  BrowserOpenUrlParams,
  BrowserTabCreateParams
} from '../../../../../shared/rpc-contract/browser/browser-tab-create-params'

function directPhoneHomePage(context: RpcContext): string | undefined {
  const { caller, callerScope, pairedDeviceId } = context
  if (
    callerScope?.kind !== 'mobile' ||
    callerScope.delegated ||
    !isHostOwnPhone(context) ||
    caller?.kind !== 'paired-device' ||
    caller.agent ||
    caller.deviceId !== pairedDeviceId ||
    context.runtime.parts.host.servesWithoutWindow()
  ) {
    return undefined
  }
  return context.runtime.parts.commands.clientUi.readBrowserHomePage()
}

export const BROWSER_TAB_LIFECYCLE_METHODS = [
  defineLayoutWriteMethod({
    name: 'browser.tabCreate',
    ...notShared('workspace'),
    callers: {
      phone: 'execution-host',
      teammate: { class: 'scoped', hostWindow: 'clientPlacement' }
    },
    params: BrowserTabCreateParams,
    handler: async ({ useHomePage, ...params }, context) => {
      const { runtime, caller, pairedDeviceId, clientKind, signal, callerScope } = context
      const tabCaller = {
        ...(pairedDeviceId ? { pairedDeviceId } : {}),
        clientKind,
        ...(pairedDeviceId && isAgentRpcCaller(caller) ? { agent: true as const } : {}),
        signal,
        selectsHostList: selectsInList(callerScope, 'host')
      }
      const { cookiesFromPage } = params
      // Only an orcad asks this way, of its browser engine; elsewhere Load here (cookiesFromPage) opens one.
      if (params.isolatedSession && !isBrowserEngineSidecarLaunch()) {
        throw new BrowserError('forbidden', 'Only Load here opens a page in its own jar.')
      }
      if (cookiesFromPage) {
        return loadClientPageOnHost(runtime, { ...params, cookiesFromPage }, tabCaller, context)
      }
      const homePage =
        useHomePage && params.url === 'about:blank' && !params.placement
          ? directPhoneHomePage(context)
          : undefined
      const tab = await runtime.browserTabCreate(
        homePage ? { ...params, url: homePage } : params,
        tabCaller
      )
      return homePage ? { ...tab, homePageUsed: true } : tab
    }
  }),
  defineLayoutWriteMethod({
    name: 'browser.openUrl',
    ...notShared('workspace'),
    callers: { phone: 'refused', teammate: { class: 'scoped', hostWindow: 'none' } },
    params: BrowserOpenUrlParams,
    handler: async (params, { runtime, signal }) =>
      runtime.browserOpenUrlOnClient(params, { signal })
  }),
  defineLayoutWriteMethod({
    name: 'browser.tabClose',
    ...notShared('workspace'),
    callers: { phone: 'refused', teammate: { class: 'scoped', hostWindow: 'ownOrShownHostPage' } },
    params: TabClose,
    handler: async (params, { runtime }) => {
      const closed = await runtime.browserTabClose(params)
      if (params.page) {
        forgetHandoffPage(params.page)
      }
      // A served page's close is applied through a tracked write; the reply waits for it.

      await runtime.parts.browser.serveBrowserTabs.closesSettled()

      return closed
    }
  })
]
