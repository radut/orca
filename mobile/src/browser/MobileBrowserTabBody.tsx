import type { ComponentProps } from 'react'
import { OpensOverHome } from '../components/feedback/OpensOverHome'
import { useOpenOverHome } from '../navigation/open-beside'
import { MobileBrowserPane } from './MobileBrowserPane'
import { MobileBrowserSurface } from './MobileBrowserSurface'
import { MobileBrowserClientHostState } from './pane-view/MobileBrowserClientHostState'
import { useBrowserBinaryScreencastGrant } from './screencast/use-browser-binary-screencast-grant'
import type { MobileCreateBrowserRef } from '../session/mobile-browser-create-types'
import { useRouteRelaysCapability } from '../worktree/execution-hosts/workspace-server-context'
import { BROWSER_CLIENT_PAGE_PHONE_SCREENSHOT_RUNTIME_CAPABILITY } from '../../../src/shared/browser/runtime/browser-runtime-capabilities'

type Props = ComponentProps<typeof MobileBrowserPane> & {
  // Given, the phone may draw the page itself through this host instead of streaming it.
  hostId?: string
  // Opens a server tab; a desktop-drawn page offers Load here through it.
  createBrowserRef?: { readonly current: MobileCreateBrowserRef | null }
}

/** The streamed page, or which desktop draws it when the host can't stream it to this phone. */
export function MobileBrowserTabBody({ hostId, createBrowserRef, ...props }: Props) {
  const { clientHost, url } = props.tab
  const streams = useBrowserBinaryScreencastGrant()
  const openOverHome = useOpenOverHome()
  // A desktop relaying this phone must also route browser.screenshot.
  const relaysScreenshot = useRouteRelaysCapability(
    BROWSER_CLIENT_PAGE_PHONE_SCREENSHOT_RUNTIME_CAPABILITY
  )
  if (!clientHost && !streams && openOverHome) {
    return <OpensOverHome onOpen={openOverHome} />
  }
  if (clientHost) {
    return (
      <MobileBrowserClientHostState
        clientHost={clientHost}
        url={url}
        client={props.client}
        worktreeId={props.worktreeId}
        browserPageId={props.tab.browserPageId}
        browserProfileId={props.tab.browserProfileId}
        canScreenshot={props.hostSupport.clientPageScreenshot && relaysScreenshot}
        canLoadHere={props.hostSupport.clientPageLoadHere}
        createBrowser={
          createBrowserRef
            ? (url, profileId, loadFrom) =>
                createBrowserRef.current?.(url, { profileId, loadFrom }) ?? Promise.resolve(false)
            : undefined
        }
        bottomInset={props.bottomInset}
        connected={props.connState === 'connected'}
        onToast={props.onToast}
      />
    )
  }
  return hostId ? (
    <MobileBrowserSurface {...props} hostId={hostId} />
  ) : (
    <MobileBrowserPane {...props} />
  )
}
