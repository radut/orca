import { defineFixture } from '../../component-fixtures/component-fixture'
import { askLiveSessionResume } from './live-session-resume-prompt'
import LiveSessionResumeDialogSurface from './LiveSessionResumeDialogSurface'

export const openElsewhere = defineFixture({
  width: 640,
  setup: () => {
    void askLiveSessionResume({ agentLabel: 'Claude Code', place: 'fix-login', canFork: true })
  },
  render: () => (
    <div className="h-[320px] bg-background">
      <LiveSessionResumeDialogSurface />
    </div>
  )
})
