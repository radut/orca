import React from 'react'
import { defineFixture } from '../../../../component-fixtures/component-fixture'
import type { CodeBlockRunState } from '../../../../../../shared/code-block-terminal-run'
import { NativeChatCodeBlockRunOutput } from './NativeChatCodeBlockRunOutput'

const lines = [
  'Starting device sign-in…',
  'To authenticate please go to: https://login.example.com/device?code=482913',
  'Waiting for the browser…'
]
const input = { send: async () => {}, interrupt: async () => {} }

/** A run still going: its output is read again every half second, as the real poll does. */
function Running(): React.JSX.Element {
  const [polls, setPolls] = React.useState(0)
  const [opened, setOpened] = React.useState<string | null>(null)
  React.useEffect(() => {
    const timer = setInterval(() => setPolls((count) => count + 1), 500)
    window.api.shell.openUrl = async (url) => setOpened(url)
    return () => clearInterval(timer)
  }, [])
  const state: CodeBlockRunState = {
    status: 'running',
    output: `${lines.join('\n')}${'.'.repeat(polls % 4)}`,
    input
  }
  return (
    <div className="native-chat-appearance bg-background p-4">
      <div className="overflow-hidden rounded-lg border border-chat-code-border bg-chat-code-surface">
        <div className="flex h-7.5 items-center px-3 font-sans text-xs text-chat-foreground-faint">
          Bash
        </div>
        <pre className="m-0 px-3.5 pt-0.5 pb-3 font-mono text-chat-code text-chat-code-foreground">
          echo sign-in
        </pre>
        <NativeChatCodeBlockRunOutput state={state} hidden={false} onToggleHidden={() => {}} />
      </div>
      <p data-opened className="mt-2 font-mono text-xs text-chat-foreground-faint">
        {opened ? `opened ${opened}` : 'nothing opened'}
      </p>
    </div>
  )
}

export const runningWithLink = defineFixture({ width: 560, render: () => <Running /> })

/** A click on the link while the run is re-read still opens the whole URL in the system browser. */
export const runningLinkClicked = defineFixture({
  width: 560,
  render: () => <Running />,
  interact: async (frame) => {
    const anchor = frame.querySelector<HTMLAnchorElement>('pre a')
    await new Promise((resolve) => setTimeout(resolve, 1200))
    anchor?.click()
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
})
