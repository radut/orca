/** Load here: reopen a desktop-drawn page on the host in a jar of its own, signed in with that desktop's cookies. */
export type MobileBrowserLoadFrom = {
  browserPageId: string
  onCookies: (copied: number | null) => void
}

export type MobileCreateBrowser = (
  rawUrl?: string,
  profileId?: string,
  loadFrom?: MobileBrowserLoadFrom,
  tappedLink?: boolean
) => Promise<boolean>

/** The session's create-browser entry; `onBusy` hears when another page is still being created. */
export type MobileCreateBrowserRef = (
  rawUrl?: string,
  options?: {
    onBusy?: (ready: Promise<boolean>) => void
    profileId?: string
    loadFrom?: MobileBrowserLoadFrom
    /** A tapped link: its tab saves a way back to where it was tapped. */
    tappedLink?: boolean
  }
) => Promise<boolean>
