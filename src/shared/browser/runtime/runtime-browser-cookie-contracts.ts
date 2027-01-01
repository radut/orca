/** Results of the browser cookie commands. */
export type BrowserCookie = {
  name: string
  value: string
  domain: string
  path: string
  expires: number
  httpOnly: boolean
  secure: boolean
  sameSite: string
}

export type BrowserCookieGetResult = { cookies: BrowserCookie[] }
export type BrowserCookieSetResult = { set: boolean }
export type BrowserCookieCopyResult = { copied: number }
export type BrowserCookieDeleteResult = { deleted: boolean }
