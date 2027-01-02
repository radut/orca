export type LiveSessionResumeChoice = 'go' | 'fork' | 'resume' | 'cancel'

export type LiveSessionResumePrompt = {
  agentLabel: string
  place: string
  canFork: boolean
}

type Pending = LiveSessionResumePrompt & { settle: (choice: LiveSessionResumeChoice) => void }

let pending: Pending | null = null
const listeners = new Set<() => void>()

function notify(): void {
  for (const listener of listeners) {
    listener()
  }
}

/** Asks what to do with a conversation another pane is still running; one prompt at a time. */
export function askLiveSessionResume(
  prompt: LiveSessionResumePrompt
): Promise<LiveSessionResumeChoice> {
  pending?.settle('cancel')
  return new Promise((resolve) => {
    const next: Pending = {
      ...prompt,
      settle: (choice) => {
        if (pending === next) {
          pending = null
          notify()
        }
        resolve(choice)
      }
    }
    pending = next
    notify()
  })
}

export function settleLiveSessionResume(choice: LiveSessionResumeChoice): void {
  pending?.settle(choice)
}

export function getLiveSessionResumePrompt(): LiveSessionResumePrompt | null {
  return pending
}

export function subscribeLiveSessionResumePrompt(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
