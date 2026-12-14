import { defineFixture } from '../../../../component-fixtures/component-fixture'
import { NativeChatToolOutput } from './NativeChatToolOutput'

const signIn = [
  'Starting device sign-in…',
  'To authenticate please go to: https://login.example.com/device?code=482913',
  'Waiting for the browser (local callback on http://localhost:8080/callback).',
  'Not links: file:///etc/hosts javascript:alert(1)'
].join('\n')

export const deviceSignIn = defineFixture({
  width: 560,
  render: () => (
    <div className="bg-chat-pane p-4">
      <NativeChatToolOutput body={{ type: 'tool-result', output: signIn }} />
    </div>
  )
})
