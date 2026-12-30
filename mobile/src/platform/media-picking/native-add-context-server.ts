import { addContextParamsSchema } from '../../mobile-web-shell/bridge/native-capabilities/bridge-add-context-verbs'
import {
  BRIDGE_CHAT_ACT_VERB,
  readBridgeChatAct
} from '../../mobile-web-shell/bridge/native-capabilities/bridge-chat-act-verb'
import { mediaPickResultSchema } from '../../mobile-web-shell/bridge/native-capabilities/bridge-media-verbs'
import type { BridgeNativeVerb } from '../../mobile-web-shell/bridge/native-capabilities/bridge-native-verbs'
import { createNativeMediaVerbServer, type NativeMediaDeps } from './native-media'
import {
  renderRecentPhotos,
  type AddContextPresenter,
  type RecentPhotoDevice
} from './native-recent-photos'

type MediaVerbServer = (verb: BridgeNativeVerb, params: unknown) => Promise<unknown>

/** The media server plus the Add context sheet: tapped recent photos stage and mint like a library pick. */
export function createAddContextMediaServer(
  deps: NativeMediaDeps & { readonly recentPhotos?: RecentPhotoDevice },
  presentAddContext: AddContextPresenter | undefined
): MediaVerbServer {
  let tappedRecent: readonly string[] | null = null
  const { recentPhotos } = deps
  const serveMedia = createNativeMediaVerbServer({
    ...deps,
    launchLibrary: async (options) => {
      const ids = tappedRecent
      tappedRecent = null
      if (ids === null || !recentPhotos) {
        return deps.launchLibrary(options)
      }
      return { canceled: false, assets: await renderRecentPhotos(recentPhotos, ids) }
    }
  })
  async function serveAddContext(params: unknown): Promise<unknown> {
    const options = addContextParamsSchema.parse(params)
    if (!presentAddContext || !recentPhotos) {
      throw new Error('this shell cannot draw the Add context sheet')
    }
    // Capture the page generation before the sheet opens, so photos chosen for a replaced page are never minted.
    const generation = deps.registry.generation
    const { choice, ids } = await presentAddContext(options)
    if (choice !== 'recent' || ids.length === 0 || deps.registry.generation !== generation) {
      return { choice, items: [] }
    }
    tappedRecent = ids
    try {
      const { items } = mediaPickResultSchema.parse(
        await serveMedia('native.media.pick', { source: 'library', multiple: true })
      )
      return { choice, items }
    } finally {
      tappedRecent = null
    }
  }
  return (verb, params) => {
    const act = verb === BRIDGE_CHAT_ACT_VERB ? readBridgeChatAct(params) : null
    return act?.part === 'addContext' ? serveAddContext(act.params) : serveMedia(verb, params)
  }
}
