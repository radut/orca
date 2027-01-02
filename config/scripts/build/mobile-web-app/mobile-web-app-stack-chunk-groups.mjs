import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  ROUTE_ENTRY_NAMESPACE,
  entryStaticClosure,
  isScriptOutput
} from './mobile-web-app-chunk-grouping.mjs'

const mobileDir = fileURLToPath(new URL('../../../../mobile', import.meta.url))

// Released phones refuse more than 256 assets, and the stack's screens split the page past that.
// Each list names one module per chunk that ships joined; the chunks keep their own code, only fewer files.
const JOINED_CHUNKS = [
  // Fleet: the routes that reach any of it reach most of it, and the Fleet screen loads it all.
  [
    'src/fleet/fleet-operations.ts',
    'src/fleet/mobile-runs-on.tsx',
    'src/fleet/MobileRemoveHostSheet.tsx',
    'src/fleet/MobileFleetView.tsx'
  ],
  // The chat card slider joins the session's paste helpers; the settings screens it also serves are the app's own.
  [
    'src/components/controls/MobileSlider.tsx',
    'src/session/native-chat/composer/delivery/mobile-native-chat-image-send.ts'
  ],
  // Both load with a new chat from the host screens.
  [
    'src/query/settings-change-signal.ts',
    'src/session/agent-launch/mobile-prompted-agent-launch.ts'
  ],
  [
    'src/platform/image-actions/image-actions-contract.ts',
    '../src/shared/file-access/path-existence-batch.ts'
  ]
]

// True when a chunk outside `members` imports, directly or not, from them and is imported by them.
function formsCycle(outputs, members) {
  const importsOf = (path) => (outputs[path]?.imports ?? []).map((imported) => imported.path)
  const outside = new Set()
  const queue = [...members].flatMap(importsOf).filter((path) => !members.has(path))
  for (const path of queue) {
    if (outside.has(path)) {
      continue
    }
    outside.add(path)
    for (const imported of importsOf(path)) {
      if (members.has(imported)) {
        return true
      }
      queue.push(imported)
    }
  }
  return false
}

/** Module groups that join the named chunks, taking their modules out of `groups`; boot and route code stays put. */
export function joinStackChunks(metafile, entryOutputPath, groups) {
  const { outputs } = metafile
  const boot = entryStaticClosure(metafile, entryOutputPath)
  const grouped = new Set(groups[0])
  const shared = Object.keys(outputs).filter(
    (path) => isScriptOutput(path) && !outputs[path].entryPoint && !boot.has(path)
  )
  const routesReaching = new Map()
  for (const route of Object.keys(outputs).filter((path) =>
    outputs[path].entryPoint?.startsWith(`${ROUTE_ENTRY_NAMESPACE}:`)
  )) {
    for (const path of entryStaticClosure(metafile, route)) {
      routesReaching.set(path, (routesReaching.get(path) ?? new Set()).add(route))
    }
  }
  const joined = JOINED_CHUNKS.map((seeds) => {
    const chunks = seeds.map((seed) => shared.find((path) => seed in outputs[path].inputs))
    if (chunks.some((path) => path === undefined)) {
      return []
    }
    // A chunk reached by routes none of the named chunks serve would carry them there.
    const served = new Set(chunks.flatMap((path) => [...(routesReaching.get(path) ?? [])]))
    const extra = shared.filter(
      (path) =>
        !chunks.includes(path) &&
        seeds.length > 2 &&
        Object.keys(outputs[path].inputs).some((input) => input.startsWith('src/fleet/')) &&
        [...(routesReaching.get(path) ?? [])].every((route) => served.has(route))
    )
    // Join one chunk at a time, skipping any that another chunk would import back (an output cycle).
    const kept = []
    for (const path of new Set([...chunks, ...extra])) {
      if (!formsCycle(outputs, new Set([...kept, path]))) {
        kept.push(path)
      }
    }
    return (kept.length > 1 ? kept : [])
      .flatMap((path) => Object.keys(outputs[path].inputs))
      .map((input) => resolve(mobileDir, input))
      .filter((module) => !grouped.has(module))
  }).filter((group) => group.length > 0)
  const taken = new Set(joined.flat())
  return [
    groups[0],
    ...groups
      .slice(1)
      .map((group) => group.filter((module) => !taken.has(module)))
      .filter((group) => group.length > 0),
    ...joined
  ]
}
