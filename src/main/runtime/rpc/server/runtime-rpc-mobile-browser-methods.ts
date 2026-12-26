/** The host's browser tabs a phone drives on the host it names; spread into the execution-host routes. */
export const MOBILE_BROWSER_RPC_METHODS = [
  'browser.back',
  // Gated on browser.certificate-trust.v1; older hosts refuse it here, which the phone treats as unavailable.
  'browser.certificate.proceed',
  'browser.dialogAccept',
  'browser.dialogDismiss',
  'browser.forward',
  'browser.goto',
  'browser.keyboardInsertText',
  'browser.keypress',
  'browser.mouseClick',
  'browser.mouseDown',
  'browser.mouseMove',
  'browser.mouseUp',
  'browser.mouseWheel',
  // Answers a streamed page's permission, sign-in or open-app prompt on the host that asked; gated on browser.page-prompts.v1.
  'browser.pagePromptAnswer',
  // Read-only list so the phone can name a tab's profile and offer the host's profiles for a new tab.
  'browser.profileList',
  'browser.reload',
  'browser.screencast',
  // A still of a page a desktop draws; gated on browser.clientHost.phoneScreenshot.v1.
  'browser.screenshot',
  'browser.screencast.ack',
  'browser.screencast.unsubscribe',
  // Gated on browser.mobile-stop.v1; older hosts refuse it here.
  'browser.stop',
  'browser.tabCreate',
  'browser.viewport',
  // Pages drawn on the phone reach the network of the workspace's host.
  'network.mobileBrowserTunnel'
] as const
