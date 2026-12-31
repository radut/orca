import { BrowserError } from '../../../browser/browser-error'

/** One shared profile here: a page can't get a jar of its own. */
export function refuseIsolatedTab<T extends Record<string, unknown>>(params: T): T {
  if (params.isolatedSession === true) {
    throw new BrowserError(
      'browser_command_unavailable',
      "This server's browser can't keep a page to itself."
    )
  }
  return params
}
