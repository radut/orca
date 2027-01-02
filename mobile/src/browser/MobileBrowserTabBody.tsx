import type { ComponentProps } from 'react'
import { OpensOverHome } from '../components/feedback/OpensOverHome'
import { useOpenOverHome } from '../navigation/open-beside'
import { MobileBrowserPane } from './MobileBrowserPane'
import { MobileBrowserSurface } from './MobileBrowserSurface'
import { MobileBrowserClientHostState } from './pane-view/MobileBrowserClientHostState'
import { useBrowserBinaryScreencastGrant } from './screencast/use-browser-binary-screencast-grant'

type Props = ComponentProps<typeof MobileBrowserPane> & {
  // Given, the phone may draw the page itself through this host instead of streaming it.
  hostId?: string
}

/** The streamed page, or which desktop draws it when the host can't stream it to this phone. */
export function MobileBrowserTabBody({ hostId, ...props }: Props) {
  const { clientHost, url } = props.tab
  const streams = useBrowserBinaryScreencastGrant()
  const openOverHome = useOpenOverHome()
  if (!clientHost && !streams && openOverHome) {
    return <OpensOverHome onOpen={openOverHome} />
  }
  if (clientHost) {
    return (
      <MobileBrowserClientHostState
        clientHost={clientHost}
        url={url}
        bottomInset={props.bottomInset}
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
