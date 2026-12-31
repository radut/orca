import { prefixRpcMethodGroup as group, type LazyRpcMethodGroup } from '../lazy-rpc-method-group'

export const LAZY_PLUGIN_RPC_METHOD_GROUPS = [
  group([], async () => (await import('./plugins/plugin-list-rpc')).PLUGIN_LIST_METHODS, {
    exactNames: ['plugins.list']
  }),
  group(['plugins.'], async () => {
    const [a, b, c, d, e] = await Promise.all([
      import('./plugins/plugins'),
      import('./plugins/plugin-view'),
      import('./plugins/plugin-dev-emit'),
      import('./plugins/plugin-dev-request'),
      import('./plugins/plugin-install-methods')
    ])
    return [
      ...a.PLUGIN_METHODS,
      ...b.PLUGIN_VIEW_METHODS,
      ...c.PLUGIN_DEV_EMIT_METHODS,
      ...d.PLUGIN_DEV_REQUEST_METHODS,
      ...e.PLUGIN_INSTALL_METHODS
    ]
  })
] as const satisfies readonly LazyRpcMethodGroup[]
