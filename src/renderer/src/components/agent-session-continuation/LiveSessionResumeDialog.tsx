import { Suspense, useSyncExternalStore } from 'react'
import { useLatchedOpen } from '@/app-shell/root-surfaces/use-latched-open'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import {
  getLiveSessionResumePrompt,
  subscribeLiveSessionResumePrompt
} from './live-session-resume-prompt'

const LiveSessionResumeDialogSurface = lazy(() => import('./LiveSessionResumeDialogSurface'))

export default function LiveSessionResumeDialog(): React.JSX.Element | null {
  const prompt = useSyncExternalStore(
    subscribeLiveSessionResumePrompt,
    getLiveSessionResumePrompt,
    getLiveSessionResumePrompt
  )
  const hasOpened = useLatchedOpen(prompt !== null)
  if (!hasOpened) {
    return null
  }
  return (
    <Suspense fallback={null}>
      <LiveSessionResumeDialogSurface />
    </Suspense>
  )
}
