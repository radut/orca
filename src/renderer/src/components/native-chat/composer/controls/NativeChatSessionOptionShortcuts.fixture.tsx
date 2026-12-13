import { useMemo, useState } from 'react'
import { Toaster } from '@/components/ui/sonner'
import { defineFixture } from '../../../../component-fixtures/component-fixture'
import type {
  SessionOptionDescriptor,
  SessionOptionsSurface
} from '../../../../../../shared/native-chat/input/native-chat-session-options'
import { useNativeChatSessionOptionShortcuts } from '../../session/options/controls/use-native-chat-session-option-shortcuts'
import { NativeChatComposerActions } from './NativeChatComposerActions'

const noop = (): void => {}
const paint = (): Promise<void> =>
  new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))

function select(
  id: string,
  category: SessionOptionDescriptor['category'],
  currentValue: string,
  choices: [string, string][]
): SessionOptionDescriptor {
  return {
    id,
    label: id,
    category,
    transport: 'agent-session',
    valueSource: 'applied',
    settable: true,
    kind: {
      type: 'select',
      currentValue,
      choices: choices.map(([value, label]) => ({ value, label }))
    }
  }
}

const PERMISSIONS: Record<'claude' | 'codex', [string, string][]> = {
  claude: [
    ['ask', 'Ask for approval'],
    ['accept-edits', 'Accept edits'],
    ['auto', 'Approve for me'],
    ['full-access', 'Full access']
  ],
  codex: [
    ['ask', 'Ask for approval'],
    ['auto', 'Approve for me'],
    ['full-access', 'Full access']
  ]
}

function ShortcutComposer({ agent }: { agent: 'claude' | 'codex' }): React.JSX.Element {
  const [snapshot, setSnapshot] = useState<SessionOptionDescriptor[]>(() => [
    select('permissionMode', 'mode', 'ask', PERMISSIONS[agent]),
    select('interactionMode', 'mode', 'default', [
      ['default', 'Build'],
      ['plan', 'Plan']
    ]),
    select('model', 'model', 'model-a', [['model-a', 'Model A']]),
    select('effort', 'thought_level', 'medium', [
      ['low', 'Low'],
      ['medium', 'Medium'],
      ['high', 'High'],
      ['max', 'Max']
    ])
  ])
  const surface = useMemo<SessionOptionsSurface>(
    () => ({
      getSnapshot: () => snapshot,
      subscribe: () => noop,
      setOption: async (id, value) => {
        setSnapshot((current) =>
          current.map((entry) =>
            entry.id === id && entry.kind.type === 'select' && typeof value === 'string'
              ? { ...entry, kind: { ...entry.kind, currentValue: value } }
              : entry
          )
        )
        return { snapshot }
      },
      invokeAction: async () => ({ snapshot })
    }),
    [snapshot]
  )
  const keys = useNativeChatSessionOptionShortcuts({
    surface,
    snapshot,
    isWorking: false,
    switchAgent: undefined
  })
  return (
    <>
      <div
        data-composer-field
        className="native-chat-appearance rounded-xl border border-chat-composer-border bg-chat-composer-surface p-1.5"
      >
        <div
          role="textbox"
          tabIndex={0}
          aria-label="Prompt"
          data-fixture-prompt
          className="min-h-10 px-2 py-1.5 text-sm text-chat-foreground outline-none"
          onKeyDown={(event) => {
            if (!keys.effort(event)) {
              keys.mode(event)
            }
          }}
        >
          Tidy the upload retry loop
        </div>
        <NativeChatComposerActions
          attachDisabled={false}
          dictationDisabled
          sendDisabled={false}
          isWorking={false}
          isDictating={false}
          isDictationHoldMode={false}
          onAttach={noop}
          onDictationToggle={noop}
          onDictationHoldStart={noop}
          onDictationHoldEnd={noop}
          onSend={noop}
          sessionOptionsSurface={surface}
          sessionOptionsSnapshot={snapshot}
          agent={agent}
        />
      </div>
      <Toaster position="top-center" toastOptions={{ className: 'font-sans text-sm' }} />
    </>
  )
}

function press(prompt: HTMLElement, init: KeyboardEventInit): void {
  prompt.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))
}

const SHIFT_TAB = { key: 'Tab', code: 'Tab', shiftKey: true }
const isMac = navigator.userAgent.includes('Mac')
const RAISE_EFFORT = {
  key: 'ArrowUp',
  code: 'ArrowUp',
  altKey: true,
  [isMac ? 'metaKey' : 'ctrlKey']: true
}

async function expectToast(text: string): Promise<void> {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    await paint()
    if (document.querySelector('[data-sonner-toast]')?.textContent?.includes(text)) {
      return
    }
  }
  throw new Error(`Expected a "${text}" toast`)
}

function shortcutFixture(agent: 'claude' | 'codex', presses: KeyboardEventInit[], toast: string) {
  return defineFixture({
    width: 560,
    render: () => (
      <div className="pt-16">
        <ShortcutComposer agent={agent} />
      </div>
    ),
    interact: async (frame) => {
      const prompt = frame.querySelector<HTMLElement>('[data-fixture-prompt]')!
      prompt.focus()
      for (const init of presses) {
        press(prompt, init)
        await paint()
      }
      await expectToast(toast)
    }
  })
}

// Claude: Ask → Accept edits, then effort Medium → High.
export const claudeCycleAndRaise = shortcutFixture(
  'claude',
  [SHIFT_TAB, RAISE_EFFORT],
  'Effort: High'
)
// Codex has no Accept edits, so its first Shift+Tab goes to Plan.
export const codexCycleToPlan = shortcutFixture('codex', [SHIFT_TAB], 'Mode: Plan')
